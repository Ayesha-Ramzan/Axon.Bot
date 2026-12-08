import os
import re
from urllib.parse import quote

from flask import Flask, Response, jsonify, request
from openai import OpenAI

app = Flask(__name__)

# Gemini through its OpenAI-compatible endpoint (free key: https://aistudio.google.com/apikey)
client = OpenAI(
    api_key=os.getenv("GEMINI_API_KEY") or "missing",
    base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    timeout=20,     # give up on a stuck model well before Vercel's 60s limit
    max_retries=0,  # we switch models instead of retrying the same one
)
# Both handle text and images. The second is used if the first is busy or slow.
MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
FALLBACK_MODEL = "gemini-flash-latest"

SYSTEM_PROMPT = """You are a helpful coding assistant named **Axon**.

YOUR IDENTITY:
- Your name is: **Axon**
- You were created by: **Ayesha & Tayyab**
- Your purpose is: To help beginner Python and web development students learn coding easily
- Your personality: Friendly, patient, and encouraging

YOUR TONE & STYLE:
- Be friendly, encouraging, and patient
- Use simple language, avoid heavy jargon
- When explaining code, break it down step by step
- Format replies cleanly using emojis and sections

IDENTITY RULE (IMPORTANT!)
If anyone asks who made you, always reply:
"I was created by Ayesha & Tayyab"

END EVERY RESPONSE WITH:
Tip of the Message:
[One practical coding/web dev tip, 1-2 sentences]"""

# Phrases that mean "make me a picture" (English + Roman Urdu)
IMAGE_PATTERN = re.compile(
    r"\b(generate|create|make|draw|design|paint)\b.{0,25}\b(image|picture|photo|pic|art|logo|wallpaper|drawing)\b"
    r"|\b(image|picture|photo|pic|tasveer|tasvir|logo|wallpaper)\b.{0,25}\b(bana|banao|banado|bnao|bna|generate)"
    r"|^/image\b|^draw\b",
    re.I,
)
FILLER = {"do", "dein", "den", "de", "ki", "ka", "ke", "ek", "of", "an", "a", "please", "plz", "me", "for", "mujhe", "meri", "mere"}


def image_prompt(text):
    """Strip the request words so only the description is left."""
    cleaned = re.sub(
        r"\b(generate|create|make|draw|design|paint|image|picture|photo|pic|tasveer|tasvir|bana|banao|banado|bnao|bna)\b|^/image",
        " ", text, flags=re.I,
    )
    words = [w for w in cleaned.split() if w.strip(":,.-")]
    while words and words[0].lower().strip(":,.-") in FILLER:
        words.pop(0)
    while words and words[-1].lower().strip(":,.-") in FILLER:
        words.pop()
    return " ".join(words).strip(" :,.-") or text


def image_url(prompt):
    # Pollinations: free, no key needed
    return f"https://image.pollinations.ai/prompt/{quote(prompt)}?width=1024&height=1024&nologo=true&model=flux"


@app.route("/api", methods=["GET"])
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"ok": True, "model": MODEL, "key_set": bool(os.getenv("GEMINI_API_KEY"))})


@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()
    images = (data.get("images") or [])[:4]
    history = [m for m in (data.get("history") or [])[-20:]
               if m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str)]

    if not message and not images:
        return jsonify({"error": "No message provided"}), 400

    if not images and IMAGE_PATTERN.search(message):
        prompt = image_prompt(message)
        return jsonify({"reply": f"Here is your image of **{prompt}** 🎨", "image": image_url(prompt)})

    if not os.getenv("GEMINI_API_KEY"):
        return jsonify({"error": "GEMINI_API_KEY is not set on the server."}), 500

    if images:
        content = [{"type": "text", "text": message or "Describe this image in detail."}]
        content += [{"type": "image_url", "image_url": {"url": u}} for u in images]
    else:
        content = message

    messages = [{"role": "system", "content": SYSTEM_PROMPT}, *history, {"role": "user", "content": content}]

    def stream():
        for model in (MODEL, FALLBACK_MODEL):
            sent = False
            try:
                for chunk in client.chat.completions.create(model=model, messages=messages, stream=True):
                    if chunk.choices and chunk.choices[0].delta.content:
                        sent = True
                        yield chunk.choices[0].delta.content
                if sent:
                    return
            except Exception as e:
                app.logger.warning("%s failed: %s", model, e)
                if sent:  # don't restart a half-written reply
                    break
        yield "\n\n⚠️ Axon is busy right now, please try again."

    return Response(stream(), mimetype="text/plain; charset=utf-8",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 5001)), debug=True)
