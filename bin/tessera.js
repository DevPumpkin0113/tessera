#!/usr/bin/env node
// 전역 명령 `tessera`(npm link). 부른 폴더를 그대로 작업 폴더로 두고 TypeScript CLI를 실행한다.
// `npm run tessera`는 저장소 폴더에서 실행되어 상대 경로가 저장소 기준이 되므로 다른 프로젝트에서는 이것을 쓴다.
import { register } from "tsx/esm/api";

register();
await import("../src/cli/main.ts");
