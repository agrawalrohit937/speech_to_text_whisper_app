from flask import Flask, render_template, request, jsonify
import whisper
import os
from transformers import pipeline

app = Flask(__name__)

UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# Load Whisper model
model = whisper.load_model("base")

# Load Sentiment Model
sentiment_model = pipeline("sentiment-analysis")

@app.route("/")
def home():
    return render_template("index.html")

@app.route("/transcribe", methods=["POST"])
def transcribe():

    audio = request.files["audio"]

    path = os.path.join(UPLOAD_FOLDER, audio.filename)

    audio.save(path)

    # Speech → Text
    result = model.transcribe(path)
    transcription = result["text"]

    # Sentiment Analysis
    sentiment = sentiment_model(transcription)

    return jsonify({
        "transcription": transcription,
        "sentiment": sentiment
    })


if __name__ == "__main__":
    app.run(debug=True)