import { t } from "../i18n";
import { type UpdateState } from "../editor/editor";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";

const SHORT_COMMIT = 7;

/**
 * 설정 화면의 앱 정보: 버전·빌드 커밋과 GitHub Releases 업데이트.
 * 업데이트를 누르면 받은 뒤 저장 확인을 거쳐 설치하고, 설치 프로그램이 앱을 다시 켠다.
 */
export function UpdateSection() {
  const editor = useEditor();
  const { update, buildInfo, canInstallUpdate } = editor;

  const commit = buildInfo?.commit.slice(0, SHORT_COMMIT);
  const version = buildInfo
    ? t(buildInfo.dirty > 0 ? "update.versionDirty" : "update.version", {
        version: buildInfo.version,
        commit: commit || "?",
      })
    : null;
  const hint =
    update.kind === "failed"
      ? update.message
      : update.kind === "available"
        ? t(canInstallUpdate ? "update.restarts" : "update.installedOnly")
        : null;
  const busy =
    update.kind === "checking" ||
    update.kind === "downloading" ||
    update.kind === "installing";

  return (
    <div className="update-row">
      <div className="update-text">
        <span>{statusText(update)}</span>
        {version && <span className="update-hint">{version}</span>}
        {hint && <span className="update-hint">{hint}</span>}
      </div>
      {update.kind === "available" ? (
        <Button
          primary
          disabled={!canInstallUpdate}
          onClick={() => void editor.installUpdate()}
        >
          {t("update.update")}
        </Button>
      ) : (
        <Button disabled={busy} onClick={() => void editor.checkForUpdate()}>
          {t("update.check")}
        </Button>
      )}
    </div>
  );
}

function statusText(update: UpdateState): string {
  switch (update.kind) {
    case "unknown":
    case "checking":
      return t("update.checking");
    case "latest":
      return t("update.latest");
    case "available":
      return t("update.available", { version: update.version });
    case "downloading":
      return update.progress === null
        ? t("update.downloading", { version: update.version })
        : t("update.downloadingPercent", {
            version: update.version,
            percent: Math.round(update.progress * 100),
          });
    case "installing":
      return t("update.installing", { version: update.version });
    case "failed":
      return t("update.failed");
  }
}
