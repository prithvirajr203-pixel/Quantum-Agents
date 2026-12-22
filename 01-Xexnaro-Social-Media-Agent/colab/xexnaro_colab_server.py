"""
Xexnaro - style + background picture server for Google Colab (Stable Diffusion XL).

The Node poster generator sends   POST <AI_URL>/generate
    { "style": "neon-tech", "subject": "a glowing magnifying glass ...", "compose": "center|right",
      "prompt": "<full prompt made by the Node app>", "negative_prompt": "...", "width": 1024, "height": 1024, "seed": 123 }
and gets a JPEG background picture back. THE STYLES ARE DEFINED HERE (STYLES below): edit the words to change the look of a style.
If "style" is unknown the server simply uses "prompt". The ids must match src/styles.js in the Node project.

Environment variables (all optional):
    MODEL      sdxl (default, best quality, ~25 s on a free T4)  |  turbo (SDXL-Turbo, ~2 s, softer detail)
    AI_TOKEN   if set, requests must send header  X-Token: <AI_TOKEN>
    PORT       default 5000
"""
import io, os, random, threading, time

import torch
from flask import Flask, jsonify, request, send_file
from PIL import Image

MODEL = os.environ.get("MODEL", "sdxl").lower()
TOKEN = os.environ.get("AI_TOKEN", "")
PORT = int(os.environ.get("PORT", "5000"))

# ---------------------------------------------------------------- STYLES (edit me) ----
STYLES = {
    "neon-tech":     "futuristic dark navy and purple digital background with glowing cyan network lines and data nodes, soft neon light, depth of field, 3D render",
    "bold-gradient": "vivid abstract smooth 3D gradient shapes, glossy spheres and ribbons, blue to violet to magenta, soft studio lighting, modern advertising look",
    "clean-light":   "bright minimal white and soft blue studio background, clean glossy 3D objects, soft shadows, airy modern corporate look",
    "workspace":     "photorealistic modern digital marketing agency workspace, laptops with blurred analytics dashboards, warm desk lamp light, shallow depth of field, cinematic",
    "city-night":    "photorealistic modern Indian city skyline at dusk with glowing bokeh lights, teal and orange tones, cinematic, long exposure",
    "green-growth":  "abstract emerald green background with rising 3D bars and upward arrows symbolising business growth, soft glow, clean modern look",
    "aurora-wave": "abstract flowing aurora ribbons in teal, indigo and violet, luminous waves, premium 3D advertising background",
    "sunset-coral": "warm coral and peach sunset gradient with glossy abstract shapes, cinematic soft glow, modern brand campaign",
    "desert-dune": "minimal sunlit desert dunes in warm sand, ivory and terracotta, elegant editorial composition, soft shadows",
    "rose-luxe": "luxurious burgundy and rose pink abstract background with soft glowing glass shapes, refined beauty campaign aesthetic",
    "retro-pop": "playful retro pop art background with bold orange, violet and pink geometric shapes, clean modern 3D style",
    "glass-orchid": "translucent orchid purple and aqua glass forms, elegant refraction and soft studio lighting, premium digital background",
    "midnight-gold": "premium midnight black and navy background with fine luminous gold lines and elegant metallic highlights",
    "arctic-frost": "bright arctic ice blue and white background, crystalline abstract forms, airy clean studio light, minimal corporate style",
    "ocean-tide": "deep ocean blue background with flowing aqua light trails and subtle water caustics, polished digital marketing art",
    "emerald-velocity": "dynamic emerald green background with luminous lime motion streaks and rising abstract forms, energetic growth campaign",
    "lavender-dream": "dreamy lavender and indigo gradient with softly glowing lilac forms, graceful modern 3D advertising background",
    "cosmic-nebula": "cosmic navy nebula with magenta and violet light clouds, tiny stars and luminous depth, refined abstract space scene",
    "carbon-luxe": "premium charcoal carbon texture with subtle brushed silver lines and restrained studio highlights, monochrome luxury design",
    "peach-blossom": "soft peach cream and blush pink background with delicate abstract petals, bright airy studio lighting, elegant spring campaign",
    "monochrome-editorial": "minimal black and white editorial studio background with architectural shadows, refined typography-led brand campaign",
    "tropical-paradise": "lush tropical teal and emerald background with abstract palm shadows and lime highlights, vibrant polished campaign art",
    "cyberpunk-alley": "stylized cyberpunk city glow in electric blue and neon pink, abstract light streaks and depth, no signs or text",
    "solar-flare": "energetic solar flare with radiant orange and golden light meeting deep electric blue, abstract high-energy brand background",
    "botanical-sage": "fresh botanical sage and cream background with soft leaf shadows, natural daylight and clean wellness brand styling",
    "royal-sapphire": "royal sapphire blue background with elegant silver highlights and refined luminous geometric forms, premium corporate campaign",
}
COMPOSE = {
    "center": "main subject large and centred slightly above the middle of the frame, calm empty space at the very top and at the bottom for text",
    "right":  "main subject on the right side of the frame, large calm empty space on the left for text",
}
TAIL = "portrait 4:5 poster background, no text, no letters, no logos, no watermark, high quality"
NEGATIVE = "text, letters, words, numbers, watermark, logo, signature, people faces, deformed, blurry, low quality, oversaturated, cluttered"
# ------------------------------------------------------------------------------------

from diffusers import AutoPipelineForText2Image

if MODEL == "turbo":
    REPO, STEPS, GUIDANCE = "stabilityai/sdxl-turbo", 4, 0.0
else:
    REPO, STEPS, GUIDANCE = "stabilityai/stable-diffusion-xl-base-1.0", 28, 6.5

print(f"[Xexnaro] loading {REPO} ...", flush=True)
pipe = AutoPipelineForText2Image.from_pretrained(
    REPO, torch_dtype=torch.float16, variant="fp16", use_safetensors=True
).to("cuda")
pipe.set_progress_bar_config(disable=True)
try:
    pipe.enable_vae_slicing()
except Exception:
    pass
print("[Xexnaro] model ready", flush=True)

app = Flask(__name__)
gpu = threading.Lock()  # one picture at a time on the GPU


def snap(v, lo=512, hi=1152):  # SDXL likes multiples of 8
    return max(lo, min(hi, int(v) // 8 * 8))


@app.get("/health")
def health():
    return jsonify(ok=True, model=REPO, gpu=torch.cuda.get_device_name(0), styles=list(STYLES), time=time.time())


@app.get("/styles")
def styles():
    return jsonify(STYLES)


@app.post("/generate")
def generate():
    if TOKEN and request.headers.get("X-Token") != TOKEN:
        return jsonify(error="bad token"), 401
    b = request.get_json(force=True, silent=True) or {}
    style, subject = b.get("style"), (b.get("subject") or "").strip()
    if style in STYLES and subject:      # the Colab server builds the prompt from its own STYLES
        prompt = f"{subject}, {STYLES[style]}, {COMPOSE.get(b.get('compose'), COMPOSE['center'])}, {TAIL}"
    else:
        prompt = (b.get("prompt") or "").strip()
    if not prompt:
        return jsonify(error="prompt (or style + subject) is required"), 400
    w, h = snap(b.get("width", 1024)), snap(b.get("height", 1280))
    seed = int(b.get("seed", random.randint(0, 2**31 - 1)))
    steps = int(b.get("steps", STEPS))
    guidance = float(b.get("guidance", GUIDANCE))
    gen_w, gen_h = w, h
    if MODEL == "turbo":                 # turbo is trained at 512 - make it small, then upscale
        k = 512 / max(w, h)
        gen_w, gen_h = snap(w * k, 384, 768), snap(h * k, 384, 768)
    kw = dict(prompt=prompt, width=gen_w, height=gen_h, num_inference_steps=steps, guidance_scale=guidance,
              generator=torch.Generator("cuda").manual_seed(seed))
    if MODEL != "turbo":
        kw["negative_prompt"] = b.get("negative_prompt") or NEGATIVE
    t0 = time.time()
    with gpu:
        img = pipe(**kw).images[0]
    if img.size != (w, h):
        img = img.resize((w, h), Image.LANCZOS)
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=93)
    buf.seek(0)
    print(f"[Xexnaro] {style or 'custom'} {w}x{h} seed={seed} {time.time()-t0:.1f}s :: {prompt[:80]}", flush=True)
    return send_file(buf, mimetype="image/jpeg")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=PORT, threaded=True)
