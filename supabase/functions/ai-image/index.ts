// Hikaye Kitabı: yapay zeka ile resim yapma (çizimden, görselden, tariften).
// fal.ai anahtarı (FAL_KEY) yalnızca burada, sunucuda durur; tarayıcıya hiç gitmez.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const FAL_KEY = Deno.env.get("FAL_KEY") ?? "";
const DAILY_PER_CLIENT = Number(Deno.env.get("AI_DAILY_LIMIT") ?? 15);
const DAILY_GLOBAL = Number(Deno.env.get("AI_GLOBAL_LIMIT") ?? 200);
const MAX_IMAGE_CHARS = 8_000_000; // ~6 MB resim

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const STYLES: Record<string, string> = {
  masal: "soft 3D animated family movie style, cute rounded characters, big expressive eyes, warm cinematic lighting",
  cizgi: "classic 2D cartoon style, bold clean outlines, flat bright cheerful colors",
  suluboya: "gentle watercolor children's picture book illustration, soft washes, delicate pencil lines, paper texture",
  pastel: "crayon and colored pencil children's book illustration, soft waxy strokes, warm cozy colors",
  kil: "claymation style, handmade plasticine figures, soft studio lighting",
  anime: "hand-painted Japanese animated film style, lush painted backgrounds, soft light",
};
const ASPECTS = new Set(["4:3", "3:4", "1:1", "16:9", "9:16", "3:2", "2:3"]);

async function fal(endpoint: string, input: Record<string, unknown>) {
  const r = await fetch(`https://fal.run/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Key ${FAL_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`fal ${endpoint} ${r.status}: ${t.slice(0, 300)}`);
  return JSON.parse(t);
}

// Çocuğun Türkçe tarifini kısa, güvenli bir İngilizce tarife çevir.
async function toEnglish(text: string): Promise<string | null> {
  if (!text.trim()) return "";
  try {
    const r = await fal("fal-ai/any-llm", {
      model: "google/gemini-2.5-flash-lite",
      system_prompt:
        "You turn a child's picture description (usually Turkish) into one short English image description for a children's storybook illustration. " +
        "Keep every character, object, color and action the child mentions. Do not add style words. " +
        "If the request is violent, sexual, scary-gory or otherwise unsuitable for young children, answer exactly BLOCKED. Output only the description.",
      prompt: text.slice(0, 600),
      temperature: 0.2,
      max_tokens: 200,
    });
    const out = String(r.output ?? "").trim();
    if (out.toUpperCase().startsWith("BLOCKED")) return null;
    return out || text;
  } catch (_) {
    return text; // çeviri olmazsa metni olduğu gibi kullan
  }
}

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function toDataUrl(url: string) {
  if (url.startsWith("data:")) return url;
  const r = await fetch(url);
  const ct = r.headers.get("content-type") ?? "image/jpeg";
  const buf = new Uint8Array(await r.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${ct};base64,${btoa(bin)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") return json({ ok: true, ready: !!FAL_KEY, styles: Object.keys(STYLES) });
  if (req.method !== "POST") return json({ error: "Yalnızca POST" }, 405);
  if (!FAL_KEY) return json({ error: "Yapay zeka henüz kurulmadı (FAL_KEY eksik)." }, 503);

  let body: { mode?: string; image?: string; prompt?: string; style?: string; aspect?: string };
  try { body = await req.json(); } catch { return json({ error: "Geçersiz istek" }, 400); }
  const mode = body.mode;
  if (mode !== "cizim" && mode !== "gorsel" && mode !== "tarif") return json({ error: "Geçersiz mod" }, 400);
  const style = STYLES[body.style ?? "masal"] ?? STYLES.masal;
  const prompt = String(body.prompt ?? "").slice(0, 600);
  const image = String(body.image ?? "");
  const aspect = ASPECTS.has(String(body.aspect)) ? String(body.aspect) : "4:3";
  if (mode === "tarif" && prompt.trim().length < 3) return json({ error: "Ne çizeyim? Biraz anlat." }, 400);
  if (mode !== "tarif") {
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(image)) return json({ error: "Resim bulunamadı" }, 400);
    if (image.length > MAX_IMAGE_CHARS) return json({ error: "Resim çok büyük" }, 413);
  }

  // Günlük sınır (IP adresi saklanmaz, sadece günlük tuzlu özeti)
  const ip = (req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "?").split(",")[0].trim();
  const day = new Date().toISOString().slice(0, 10);
  const client = await sha(`${ip}|${day}|hikaye-kitabi`);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ count: mine }, { count: all }] = await Promise.all([
    db.from("ai_image_usage").select("id", { count: "exact", head: true }).eq("client_hash", client).gte("created_at", since),
    db.from("ai_image_usage").select("id", { count: "exact", head: true }).gte("created_at", since),
  ]);
  if ((mine ?? 0) >= DAILY_PER_CLIENT) return json({ error: `Bugünkü sihir hakkın bitti (${DAILY_PER_CLIENT} resim). Yarın yine gel!` }, 429);
  if ((all ?? 0) >= DAILY_GLOBAL) return json({ error: "Bugün çok resim yapıldı, yarın tekrar dene." }, 429);
  const { data: row } = await db.from("ai_image_usage").insert({ client_hash: client, mode }).select("id").single();

  try {
    const desc = await toEnglish(prompt);
    if (desc === null) return json({ error: "Bu tarifi çizemem. Başka bir şey anlatır mısın?" }, 400);
    let res;
    if (mode === "tarif") {
      res = await fal("fal-ai/flux-pro/kontext/text-to-image", {
        prompt: `A children's storybook illustration: ${desc}. Style: ${style}. Friendly, wholesome, no text or letters.`,
        aspect_ratio: aspect, safety_tolerance: "1", output_format: "jpeg", sync_mode: true, num_images: 1,
      });
    } else {
      const what = mode === "cizim"
        ? "Turn this child's drawing into a finished children's storybook illustration. Keep the same characters, shapes, poses, composition and main colors of the drawing so the child recognizes it"
        : "Redraw this picture as a children's storybook illustration. Keep the subject, poses and composition recognizable";
      res = await fal("fal-ai/flux-pro/kontext", {
        prompt: `${what}. Style: ${style}.${desc ? ` Also: ${desc}.` : ""} Friendly, wholesome, no text or letters.`,
        image_url: image, safety_tolerance: "1", output_format: "jpeg", sync_mode: true, num_images: 1,
      });
    }
    if (res?.has_nsfw_concepts?.some?.(Boolean)) return json({ error: "Bu resim çocuklara uygun çıkmadı, tekrar dene." }, 422);
    const url = res?.images?.[0]?.url;
    if (!url) throw new Error("Resim gelmedi");
    const dataUrl = await toDataUrl(url);
    if (row) await db.from("ai_image_usage").update({ ok: true }).eq("id", row.id);
    return json({ image: dataUrl, left: Math.max(0, DAILY_PER_CLIENT - (mine ?? 0) - 1) });
  } catch (e) {
    console.error(e);
    return json({ error: "Sihir şu an olmadı, biraz sonra tekrar dene." }, 502);
  }
});
