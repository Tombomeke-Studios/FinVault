// What each plan gives (#166–#168). The rules live in shared/src/plans.ts,
// which the wallet service enforces; the app reads the same file so it can
// only show what the server allows. (No imports there, so Metro takes it as
// it is; metro.config.js watches the repo root.)
export * from '../../../../shared/src/plans';
