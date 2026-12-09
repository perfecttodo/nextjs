import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import fs from 'fs';

export async function synthesizeWithNodeEdgeTts(
  text: string,
  voice: string,
  outMp3: string,
  rateScale = 1.0
) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const ratePct = Math.round((rateScale - 1) * 100);
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;

  return new Promise<void>((resolve, reject) => {
    const { audioStream } = tts.toStream(text, { rate: rateStr });
    const out = fs.createWriteStream(outMp3);

    audioStream.pipe(out);

    out.on('finish', () => resolve());
    out.on('error', reject);
    audioStream.on('error', reject);
  });
}