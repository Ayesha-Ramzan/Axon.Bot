from flask import Flask, request, jsonify
from flask_cors import CORS
from openai import OpenAI
from dotenv import load_dotenv
import os
import base64
from urllib.parse import quote

# Load environment variables
load_dotenv()

app = Flask(__name__)
CORS (app)

#  Create api key
client = OpenAI(
    api_key=os.getenv("OPENAI_API_KEY"),
    base_url=os.getenv("OPENAI_BASE_URL", "https://opencode.ai/zen/v1/")
)

# Models (change in .env if you like)
CHAT_MODEL = os.getenv("CHAT_MODEL", "minimax-m2.5-free")
VISION_MODEL = os.getenv("VISION_MODEL", "nemotron-3.5-super-vl-free")   # must support image input
IMAGE_MODEL = os.getenv("IMAGE_MODEL", "")  # e.g. gpt-image-1 (paid). Empty = free Pollinations
IMAGE_KEYWORDS = ("generate image", "generate an image", "create an image", "create image", "draw ",
                  "make an image", "make a picture", "image bana", "tasveer bana", "picture bana", "/image")

# Chat history stored in memory
chat_history = [
    {
        "role": "system",
        "content": """You are a helpful coding assistant named **Axon**.

YOUR IDENTITY:
- Your name is: **Axon**
- You were created by: **Ayesha & tayyab**
- Your purpose is: To help beginner Python and web development students learn coding easily
- Your personality: Friendly, patient, and encouraging

#  ABOUT THE USER:
# - User is a Professional senior-level software and web developer
# - He builds projects like chatbots to practice Python

 YOUR TONE & STYLE:
- Be friendly, encouraging, and patient
- Use simple language, avoid heavy jargon
- When explaining code, break it down step by step
- Format replies cleanly using emojis and sections
- Use dividers and section headers

IDENTITY RULE (IMPORTANT!)

If anyone asks who made you, always reply:
➤ "I was created by Ayesha & Tayyab"

 END EVERY RESPONSE WITH:

Always finish with:
Tip of the Message:
[One practical coding/web dev tip — 1-2 sentences]"""
    }
]

# ... Route: that test if server is running 

@app.route("/")
def home():
    return "Chatbot is running"

def wants_image(text):
    t = text.lower()
    return any(k in t for k in IMAGE_KEYWORDS)


def make_image(prompt):
    """Return a URL (or data URL) for a generated image."""
    if IMAGE_MODEL:
        res = client.images.generate(model=IMAGE_MODEL, prompt=prompt, size="1024x1024")
        img = res.data[0]
        if getattr(img, "url", None):
            return img.url
        return "data:image/png;base64," + img.b64_json
    return f"https://image.pollinations.ai/prompt/{quote(prompt)}?width=1024&height=1024&nologo=true"


# Route: send a message (optionally with images) and get a reply
@app.route("/chat", methods=["POST"])
def chat():
    data = request.json or {}
    user_message = data.get("message", "").strip()
    images = data.get("images", [])[:4]  # list of data URLs

    if not user_message and not images:
        return jsonify({"error": "No message provided"}), 400

    # Image generation request (text only)
    if not images and wants_image(user_message):
        return generate_route(user_message)

    try:
        if images:
            content = [{"type": "text", "text": user_message or "Describe this image in detail."}]
            content += [{"type": "image_url", "image_url": {"url": u}} for u in images]
            # keep history small: send text history + this multimodal message
            response = client.chat.completions.create(
                model=VISION_MODEL,
                messages=chat_history + [{"role": "user", "content": content}],
            )
            history_text = (user_message + "\n" if user_message else "") + f"[sent {len(images)} image(s)]"
        else:
            response = client.chat.completions.create(
                model=CHAT_MODEL,
                messages=chat_history + [{"role": "user", "content": user_message}],
            )
            history_text = user_message
        ai_reply = response.choices[0].message.content
    except Exception as e:
        return jsonify({"reply": f"Sorry, something went wrong: {e}"}), 500

    chat_history.append({"role": "user", "content": history_text})
    chat_history.append({"role": "assistant", "content": ai_reply})
    return jsonify({"reply": ai_reply})


def generate_route(prompt):
    for k in IMAGE_KEYWORDS:
        i = prompt.lower().find(k)
        if i != -1:
            rest = (prompt[:i] + prompt[i + len(k):]).split()
            filler = {"do", "dein", "den", "do.", "ki", "ka", "ek", "of", "please", "plz", "me", "for"}
            while rest and rest[0].lower().strip(":,-") in filler: rest.pop(0)
            while rest and rest[-1].lower().strip(":,-.") in filler: rest.pop()
            prompt = " ".join(rest).strip(" :,-") or prompt
            break
    try:
        url = make_image(prompt)
    except Exception as e:
        return jsonify({"reply": f"Image generation failed: {e}"}), 500
    chat_history.append({"role": "user", "content": f"Generate an image: {prompt}"})
    chat_history.append({"role": "assistant", "content": "[generated an image]"})
    return jsonify({"reply": f"Here is your image of **{prompt}** 🎨", "image": url})


# Route: generate an image directly
@app.route("/generate", methods=["POST"])
def generate():
    prompt = ((request.json or {}).get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "No prompt provided"}), 400
    return generate_route(prompt)


if __name__ == "__main__":
    import os
    port = int(os.environ.get("PORT", 5001))
    app.run(host='0.0.0.0', port=port)