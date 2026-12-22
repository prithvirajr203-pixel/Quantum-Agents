
import torch
import soundfile as sf
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer

# -----------------------------------
# 1. Select device
# -----------------------------------
device = "cuda:0" if torch.cuda.is_available() else "cpu"

print("Using device:", device)

# -----------------------------------
# 2. Load Indic Parler-TTS model
# -----------------------------------
model_name = "ai4bharat/indic-parler-tts"

print("Loading TTS model...")

model = ParlerTTSForConditionalGeneration.from_pretrained(
    model_name
).to(device)

tokenizer = AutoTokenizer.from_pretrained(model_name)

print("Model loaded successfully!")

# -----------------------------------
# 3. Tamil text to speak
# -----------------------------------
prompt = """
வணக்கம்! நான் ரம்யா, Xexnaro நிறுவனத்திலிருந்து பேசுகிறேன்.
உங்களுக்கு என்ன உதவி வேண்டும்?
"""

# -----------------------------------
# 4. Female voice description
# -----------------------------------
description = (
    "A female speaker delivers warm, clear and natural speech "
    "with a moderate pitch and engaging rhythm in a quiet room."
)

# -----------------------------------
# 5. Tokenize input
# -----------------------------------
print("Preparing speech...")

input_ids = tokenizer(
    description,
    return_tensors="pt"
).input_ids.to(device)

prompt_ids = tokenizer(
    prompt,
    return_tensors="pt"
).input_ids.to(device)

# -----------------------------------
# 6. Generate voice
# -----------------------------------
print("Generating voice. Please wait...")

with torch.inference_mode():
    generation = model.generate(
        input_ids=input_ids,
        prompt_input_ids=prompt_ids
    )

# -----------------------------------
# 7. Convert generated audio
# -----------------------------------
audio = generation.cpu().numpy().squeeze()

# -----------------------------------
# 8. Save audio
# -----------------------------------
output_file = "output.wav"

sf.write(
    output_file,
    audio,
    model.config.sampling_rate
)

print("Voice generated successfully!")
print("Saved as:", output_file)

# -----------------------------------
# 9. Play audio automatically
# -----------------------------------
print("Playing Ramya's voice...")

import os

if os.name == "nt":
    os.startfile(os.path.abspath(output_file))
else:
    print("Open output.wav using your audio player.")

print("Completed!")
