// Speech for the voice staff and the board call. ElevenLabs when a key is
// set; otherwise 204, and the browser's built-in voice takes over.

const VOICE = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
const TTS_MODEL = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";

export async function POST(req: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  const { text } = (await req.json()) as { text?: string };
  if (!key || !text?.trim()) return new Response(null, { status: 204 });
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 900), model_id: TTS_MODEL }),
    });
    if (!res.ok || !res.body) {
      console.error(`[cambrian] tts: ElevenLabs answered ${res.status}`);
      return new Response(null, { status: 204 });
    }
    return new Response(res.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
  } catch (error) {
    console.error("[cambrian] tts:", error);
    return new Response(null, { status: 204 });
  }
}
