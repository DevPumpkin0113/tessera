import { useState } from "react";
import { t } from "../i18n";
import { useEditor } from "./useEditor";

const SHORT_COMMIT = 7;

/**
 * 설정 화면의 앱 정보: 빌드 커밋과 소스 폴더에서 다시 빌드하는 업데이트.
 * 빌드가 몇 분 걸리고 끝나면 앱을 닫으므로 시작 전에 한 번 묻는다.
 */
export function UpdateSection() {
  const editor = useEditor();
  const { update, updateStarted } = editor;
  const [confirming, setConfirming] = useState(false);

  if (!update) return null;

  const commit = update.buildCommit.slice(0, SHORT_COMMIT);
  const build = commit
    ? t(update.buildDirty > 0 ? "update.buildDirty" : "update.build", {
        commit,
      })
    : null;
  const status = !update.available
    ? t("update.latest")
    : update.ahead === null
      ? t("update.diverged")
      : t("update.available", { count: update.ahead });
  const failed = update.lastInstall?.ok === false ? update.lastInstall : null;
  const notes = updateStarted
    ? [t("update.started")]
    : confirming
      ? [
          update.dirty > 0 ? t("update.dirty", { count: update.dirty }) : null,
          t("update.restarts"),
        ]
      : !update.canInstall
        ? [t("update.installedOnly")]
        : failed
          ? [t("update.lastFailed", { message: failed.message })]
          : [];
  const hint = notes.filter(Boolean).join(" · ");

  const start = async () => {
    setConfirming(false);
    await editor.installUpdate();
  };

  return (
    <div className="update-row">
      <div className="update-text">
        <span>{status}</span>
        {build && <span className="update-hint">{build}</span>}
        {hint && <span className="update-hint">{hint}</span>}
      </div>
      {confirming ? (
        <div className="update-buttons">
          <button type="button" onClick={() => setConfirming(false)}>
            {t("update.cancel")}
          </button>
          <button
            type="button"
            className="primary"
            // 누른 "업데이트" 버튼이 사라지므로 초점을 여기로 옮겨 키보드로 이어 갈 수 있게 한다.
            autoFocus
            onClick={() => void start()}
          >
            {t("update.start")}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={update.available ? "primary" : undefined}
          disabled={!update.canInstall || updateStarted}
          onClick={() => setConfirming(true)}
        >
          {t(update.available ? "update.update" : "update.rebuild")}
        </button>
      )}
    </div>
  );
}
