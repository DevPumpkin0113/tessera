//! 새로 만들기·열기·저장과 저장하지 않은 변경 확인.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use gpui::{
    AsyncWindowContext, Context, Entity, Focusable, PathPromptOptions, PromptLevel, SharedString,
    WeakEntity, Window, div, prelude::*, px, rgb,
};
use gpui_kit::component::WindowExt;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::dialog::{DialogAction, DialogClose, DialogFooter};
use gpui_kit::component::input::{Input, InputState};
use tessera_core::{
    Document, FileError, MAX_IMAGE_SIDE, load_image, save_png, validate_size, with_png_extension,
};

use super::Editor;
use crate::theme;

const UNTITLED_FILE_NAME: &str = "untitled.png";

impl Editor {
    /// Aseprite의 New Sprite처럼 너비·높이를 묻는다.
    pub(super) fn show_new_sprite_dialog(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let (width, height) = {
            let document = self.document.borrow();
            (document.width(), document.height())
        };
        let width = size_input(width, window, cx);
        let height = size_input(height, window, cx);
        let error: Rc<RefCell<Option<SharedString>>> = Rc::default();
        let editor = cx.weak_entity();
        let focus_first = Cell::new(true);

        window.open_dialog(cx, move |dialog, window, cx| {
            if focus_first.replace(false) {
                width.focus_handle(cx).focus(window, cx);
            }
            let (width_state, height_state) = (width.clone(), height.clone());
            let (error_slot, editor) = (error.clone(), editor.clone());
            dialog
                .title("New Sprite")
                .w(px(320.0))
                .footer(
                    DialogFooter::new()
                        .child(DialogClose::new().trigger(|button| button.label("Cancel")))
                        .child(
                            DialogAction::new()
                                .child(Button::new("create").primary().label("Create")),
                        ),
                )
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .gap_2()
                        .child(labeled("Width", Input::new(&width)))
                        .child(labeled("Height", Input::new(&height)))
                        .children(
                            error
                                .borrow()
                                .clone()
                                .map(|message| div().text_color(rgb(theme::ERROR)).child(message)),
                        ),
                )
                .on_ok(move |_, window, cx| {
                    let parse = |state: &Entity<InputState>| {
                        state.read(cx).value().trim().parse::<u32>().ok()
                    };
                    let size = parse(&width_state)
                        .zip(parse(&height_state))
                        .filter(|&(w, h)| validate_size(w, h).is_ok());
                    let Some((w, h)) = size else {
                        *error_slot.borrow_mut() =
                            Some(format!("Width and height must be 1 to {MAX_IMAGE_SIDE}.").into());
                        window.refresh();
                        return false;
                    };
                    editor
                        .update(cx, |editor, cx| {
                            editor.confirm_discard(window, cx, move |editor, _, cx| {
                                editor.replace_document(Document::new(w, h), None, cx)
                            })
                        })
                        .ok();
                    true
                })
        });
    }

    pub(super) fn open(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.confirm_discard(window, cx, |editor, window, cx| {
            editor.choose_and_open(window, cx)
        });
    }

    fn choose_and_open(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let receiver = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: false,
            prompt: Some("Open".into()),
        });
        cx.spawn_in(window, async move |this, cx| {
            let path = match receiver.await {
                Ok(Ok(Some(mut paths))) if !paths.is_empty() => paths.swap_remove(0),
                Ok(Err(error)) => {
                    return show_error(cx, "Could not choose a file", &error.to_string()).await;
                }
                _ => return,
            };
            match load_image(&path) {
                Ok(image) => {
                    this.update(cx, |editor, cx| {
                        editor.replace_document(Document::from_image(image), Some(path), cx)
                    })
                    .ok();
                }
                Err(error) => show_error(cx, "Could not open", &describe(&path, &error)).await,
            }
        })
        .detach();
    }

    pub(super) fn save(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        cx.spawn_in(window, async move |this, cx| {
            save_document(this, cx, false).await;
        })
        .detach();
    }

    pub(super) fn save_as(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        cx.spawn_in(window, async move |this, cx| {
            save_document(this, cx, true).await;
        })
        .detach();
    }

    /// 저장하지 않은 변경이 있으면 저장할지 묻고, 버려도 되면 `then`을 부른다.
    pub(super) fn confirm_discard(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
        then: impl FnOnce(&mut Editor, &mut Window, &mut Context<Editor>) + 'static,
    ) {
        if !self.document.borrow().is_modified() {
            return then(self, window, cx);
        }
        let answer = window.prompt(
            PromptLevel::Warning,
            &format!("Save changes to {}?", self.display_name()),
            Some("Your changes will be lost if you don't save them."),
            &["Save", "Don't Save", "Cancel"],
            cx,
        );
        cx.spawn_in(window, async move |this, cx| {
            let proceed = match answer.await {
                Ok(0) => save_document(this.clone(), cx, false).await,
                Ok(1) => true,
                _ => false,
            };
            if proceed {
                this.update_in(cx, |editor, window, cx| then(editor, window, cx))
                    .ok();
            }
        })
        .detach();
    }

    /// 창 닫기 요청. 저장하지 않은 변경이 있으면 먼저 묻고, 확인되면 창을 직접 닫는다.
    pub(super) fn should_close(&mut self, window: &mut Window, cx: &mut Context<Self>) -> bool {
        if self.close_confirmed || !self.document.borrow().is_modified() {
            return true;
        }
        self.confirm_discard(window, cx, |editor, window, _| {
            editor.close_confirmed = true;
            window.remove_window();
        });
        false
    }

    fn write_png(&mut self, path: &Path, cx: &mut Context<Self>) -> Result<(), FileError> {
        save_png(self.document.borrow().image(), path)?;
        self.document.borrow_mut().mark_saved();
        self.path = Some(path.to_path_buf());
        cx.notify();
        Ok(())
    }

    fn dialog_directory(&self) -> PathBuf {
        self.path
            .as_deref()
            .and_then(Path::parent)
            .map(Path::to_path_buf)
            .or_else(std::env::home_dir)
            .unwrap_or_default()
    }

    fn suggested_file_name(&self) -> String {
        self.path
            .as_deref()
            .and_then(Path::file_name)
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| UNTITLED_FILE_NAME.into())
    }
}

/// 저장한다. 경로가 없거나 `ask_path`면 저장 위치를 묻는다. 저장했으면 `true`.
async fn save_document(
    this: WeakEntity<Editor>,
    cx: &mut AsyncWindowContext,
    ask_path: bool,
) -> bool {
    let Ok((current, directory, name)) = this.read_with(cx, |editor, _| {
        (
            editor.path.clone(),
            editor.dialog_directory(),
            editor.suggested_file_name(),
        )
    }) else {
        return false;
    };
    let path = match current.filter(|_| !ask_path) {
        Some(path) => path,
        None => {
            let Ok(receiver) = cx.update(|_, cx| cx.prompt_for_new_path(&directory, Some(&name)))
            else {
                return false;
            };
            match receiver.await {
                Ok(Ok(Some(path))) => with_png_extension(path),
                Ok(Err(error)) => {
                    show_error(cx, "Could not choose a file", &error.to_string()).await;
                    return false;
                }
                _ => return false,
            }
        }
    };
    match this.update(cx, |editor, cx| editor.write_png(&path, cx)) {
        Ok(Ok(())) => true,
        Ok(Err(error)) => {
            show_error(cx, "Could not save", &describe(&path, &error)).await;
            false
        }
        Err(_) => false,
    }
}

async fn show_error(cx: &mut AsyncWindowContext, message: &str, detail: &str) {
    let answer = cx.prompt(PromptLevel::Critical, message, Some(detail), &["OK"]);
    let _ = answer.await;
}

fn describe(path: &Path, error: &FileError) -> String {
    format!("{}\n{error}", path.display())
}

fn size_input(value: u32, window: &mut Window, cx: &mut Context<Editor>) -> Entity<InputState> {
    cx.new(|cx| InputState::new(window, cx).default_value(value.to_string()))
}

fn labeled(label: &'static str, input: Input) -> impl IntoElement {
    div()
        .flex()
        .items_center()
        .gap_2()
        .child(div().w(px(56.0)).child(label))
        .child(div().flex_1().child(input))
}
