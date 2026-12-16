// Signs release builds with your own key, kept outside the repo:
//   ~/.config/riff-journal/keystore.properties   (or the path in RIFF_SIGNING)
// with storeFile (absolute path), storePassword, keyAlias and keyPassword.
// Without that file a release build comes out UNSIGNED, never debug-signed: an unsigned APK won't
// install, so the mistake is obvious, while a debug-signed one could never be updated later.
// Debug builds don't need the file.
// android/ is generated (expo prebuild), so this runs on every prebuild rather than being edited in.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// riff-journal: release signing';

const LOAD = `${MARKER}
def riffSigningFile = file(System.getenv('RIFF_SIGNING') ?: "\${System.getProperty('user.home')}/.config/riff-journal/keystore.properties")
def riffSigning = null
if (riffSigningFile.isFile()) {
    riffSigning = new Properties()
    riffSigningFile.withInputStream { riffSigning.load(it) }
}

`;

const RELEASE_CONFIG = `
        if (riffSigning != null) {
            release {
                storeFile file(riffSigning.getProperty('storeFile'))
                storePassword riffSigning.getProperty('storePassword')
                keyAlias riffSigning.getProperty('keyAlias')
                keyPassword riffSigning.getProperty('keyPassword')
            }
        }`;

function addReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  let out = gradle.replace(/^android \{/m, `${LOAD}android {`);
  // A release entry next to the template's debug one.
  out = out.replace(/(signingConfigs \{\n\s*debug \{[^}]*\})/, `$1${RELEASE_CONFIG}`);
  // The release build type signs with it, or not at all (never with the debug key).
  out = out.replace(
    /(release \{[^{}]*?)signingConfig signingConfigs\.debug/,
    '$1signingConfig riffSigning != null ? signingConfigs.release : null'
  );
  if (!out.includes('signingConfigs.release : null') || !out.includes(MARKER) || !out.includes("riffSigning.getProperty('keyAlias')")) {
    throw new Error('withReleaseSigning: android/app/build.gradle no longer looks as expected; update the plugin.');
  }
  return out;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = addReleaseSigning(mod.modResults.contents);
    return mod;
  });
};
module.exports.addReleaseSigning = addReleaseSigning;
