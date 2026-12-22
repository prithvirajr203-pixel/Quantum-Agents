
from faster_whisper import WhisperModel

print("Loading Whisper Small model...")

model = WhisperModel(
    "small",
    device="cpu",
    compute_type="int8"
)

audio_file = input("Enter audio file path: ")

for language in ["ta", None]:

    print("\n------------------------------")
    print("Testing:", language or "Automatic detection")

    segments, info = model.transcribe(
        audio_file,
        language=language,
        beam_size=5,
        vad_filter=False
    )

    recognized_text = "".join(segment.text for segment in segments)

    print("Detected language:", info.language)
    print("Language probability:", round(info.language_probability, 3))
    print("Recognized speech:", recognized_text)
