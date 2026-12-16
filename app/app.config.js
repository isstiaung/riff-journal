// The parts of the Expo config that differ for each copy of Riff Journal come from the environment,
// so app.json holds none of them: app/.env (gitignored, see .env.example), which Expo CLI loads
// for `expo start` and scripts/build.mjs loads for `npm run build`.
//   EAS_PROJECT_ID   your Expo project (`npx eas-cli init` creates one and prints its ID)
//   ANDROID_PACKAGE  optional; the Android application ID, default com.riffjournal.app
module.exports = ({ config }) => {
  const projectId = process.env.EAS_PROJECT_ID?.trim();
  const androidPackage = process.env.ANDROID_PACKAGE?.trim();
  return {
    ...config,
    android: { ...config.android, ...(androidPackage ? { package: androidPackage } : {}) },
    extra: { ...config.extra, ...(projectId ? { eas: { projectId } } : {}) },
  };
};
