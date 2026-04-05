import { Audio, InterruptionModeAndroid } from 'expo-av';

let recording: Audio.Recording | null = null;

export async function requestPermissions(): Promise<boolean> {
  const { granted } = await Audio.requestPermissionsAsync();
  return granted;
}

export async function startRecording(): Promise<Audio.Recording> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
    playThroughEarpieceAndroid: false,
  });

  const { recording: newRecording } = await Audio.Recording.createAsync(
    {
      android: {
        extension: '.m4a',
        outputFormat: Audio.AndroidOutputFormat.MPEG_4,
        audioEncoder: Audio.AndroidAudioEncoder.AAC,
        sampleRate: 44100,
        numberOfChannels: 1,
        bitRate: 128000,
      },
      ios: {
        extension: '.m4a',
        outputFormat: Audio.IOSOutputFormat.MPEG4AAC,
        audioQuality: Audio.IOSAudioQuality.HIGH,
        sampleRate: 44100,
        numberOfChannels: 1,
        bitRate: 128000,
      },
      web: {},
    },
    (status) => {
      // Metering callback - used for waveform visualization
      if (status.isRecording && status.metering !== undefined) {
        recordingMeteringCallback?.(status.metering);
      }
    },
    100 // Update every 100ms
  );

  recording = newRecording;
  return newRecording;
}

let recordingMeteringCallback: ((metering: number) => void) | null = null;

export function setMeteringCallback(cb: ((metering: number) => void) | null) {
  recordingMeteringCallback = cb;
}

export async function stopRecording(): Promise<{ uri: string; durationMs: number } | null> {
  if (!recording) return null;

  try {
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    const status = await recording.getStatusAsync();
    recording = null;

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
    });

    if (!uri) return null;
    return {
      uri,
      durationMs: status.durationMillis ?? 0,
    };
  } catch {
    recording = null;
    return null;
  }
}

export async function playAudio(uri: string): Promise<Audio.Sound> {
  const { sound } = await Audio.Sound.createAsync({ uri });
  await sound.playAsync();
  return sound;
}

export async function stopAudio(sound: Audio.Sound): Promise<void> {
  await sound.stopAsync();
  await sound.unloadAsync();
}

export function getRecording(): Audio.Recording | null {
  return recording;
}
