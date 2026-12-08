# Axon

An AI chat assistant that answers questions, explains code, understands images and generates images.

**Live:** https://axon-bot-ai.vercel.app

![Axon screenshot](docs/screenshot.png)

## Features

- Chat with streamed replies
- Image understanding: attach a picture and ask about it
- Image generation: just ask, e.g. "generate an image of a cat on the moon"
- Emoji picker
- Profile with photo, saved in the browser
- Settings: dark mode, font size, Enter to send, suggestions
- Works on desktop and mobile

## Tech

| Part | Used |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Python, Flask (Vercel serverless function) |
| Chat and vision | Google Gemini (`gemini-flash-lite-latest`, backup `gemini-flash-latest`) |
| Image generation | Pollinations |

## Run locally

```bash
pip install -r requirements.txt
export GEMINI_API_KEY=your_key
vercel dev
```

Then open http://localhost:3000.

## Deploy

1. Import the repo on Vercel.
2. Add `GEMINI_API_KEY` in Project → Settings → Environment Variables.
3. Deploy.

Get a free key at https://aistudio.google.com/apikey.

## Authors

Ayesha & Tayyab
