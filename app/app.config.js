// The parts of the Expo config that differ for each copy of Riff Journal come from the environment,
// so app.json holds none of them: app/.env (gitignored, see .env.example), read by Expo CLI for
// `expo start` and by scripts/build.mjs for `npm run build`.
//   ANDROID_PACKAGE  optional; the Android application ID, default com.riffjournal.app
module.exports = ({ config }) => {
  const androidPackage = process.env.ANDROID_PACKAGE?.trim();
  return {
    ...config,
    android: { ...config.android, ...(androidPackage ? { package: androidPackage } : {}) },
  };
};
