from flask import Flask, request, jsonify
from flask_cors import CORS
from openai import OpenAI
from dotenv import load_dotenv
import os

# Load environment variables
load_dotenv()

app = Flask(__name__)
CORS (app)

#  Create api key
client = OpenAI(
    api_key=os.getenv("OPENAI_API_KEY"),
    base_url=os.getenv("OPENAI_BASE_URL", "https://opencode.ai/zen/v1/")
)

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

# Route: send a message and get a reply
@app.route("/chat", methods=["POST"])
def chat():
    data = request.json
    user_message = data.get("message", "")

    if not user_message:
        return jsonify({"error": "No message provided"}), 400
        
    chat_history.append(
        {"role": "user", "content": user_message }
    )


    # Send chat history to llm
    response = client.chat.completions.create(
        model="minimax-m2.5-free",
        messages = chat_history
    )
    
    ai_reply = response.choices[0].message.content

    chat_history.append({
        "role": "assistant",
        "content": ai_reply
    })


    # return ai reply to frontend

    return jsonify({"reply": ai_reply})


if __name__ == "__main__":
    import os
    port = int(os.environ.get("PORT", 5001))
    app.run(host='0.0.0.0', port=port)