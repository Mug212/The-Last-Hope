# The soldiers' voices

Every sentence a soldier can say is in `src/ai/lines.ts`. These scripts record each one in four voices and pack them into `assets/audio/voices/`.

1. `cd tools/voices && npm install` (the speech engine, about 400 MB, stays out of the game)
2. Download from https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX (Apache-2.0) into `tools/voices/models/kokoro/`:
   `config.json`, `tokenizer.json`, `tokenizer_config.json` and `onnx/model_quantized.onnx`
3. `npm run voices` from the project folder. The first run takes about 50 minutes on a laptop; later runs only record what is new. It needs `ffmpeg`.
4. Optional: `node tools/voices/check.mjs fenrir` listens to a voice with a speech recogniser and lists what it did not understand.
   For that, put `onnx-community/whisper-base.en` in `tools/voices/models/whisper/` (`config.json`, `generation_config.json`, `preprocessor_config.json`, `tokenizer.json`, `tokenizer_config.json`, `onnx/encoder_model_quantized.onnx`, `onnx/decoder_model_merged_quantized.onnx`).

`VOICES_HOME` points the scripts at another folder for the engine, the models and the cache.

A sentence without a recording is not an error in the game: it is shown as a subtitle only. `tests/lines.test.ts` fails, so it is not forgotten.

**These voices are for soldiers only.** The words in the death scene are a real recording and are never made this way.
