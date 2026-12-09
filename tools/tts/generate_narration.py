#!/usr/bin/env python3
"""
Generador de narración por escenas para TapKeyPass utilizando Qwen3-TTS-12Hz-1.7B-Base.
Autor: Ing. Heri Espinosa

Uso:
  # 1. Validar el manifiesto de escenas sin requerir GPU ni descargar pesos:
  python tools/tts/generate_narration.py --dry-run

  # 2. Generar los archivos .wav por escena (requiere qwen-tts / torch / soundfile):
  python tools/tts/generate_narration.py --ref-audio ruta/voz_referencia.wav --ref-text "Transcripción exacta de referencia."
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import TypedDict


class SceneItem(TypedDict):
    id: str
    title: str
    text: str


class ScenesManifest(TypedDict):
    project: str
    author: str
    model: str
    language: str
    sampleRateHz: int
    scenes: list[SceneItem]


def load_manifest(manifest_path: Path) -> ScenesManifest:
    """Carga y valida la estructura mínima del manifiesto de narración."""
    raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or not isinstance(raw.get("scenes"), list):
        raise ValueError("El manifiesto no contiene una lista válida de escenas.")
    for scene in raw["scenes"]:
        if not scene.get("id") or not scene.get("text"):
            raise ValueError(f"Escena inválida en manifiesto: {scene!r}")
    return raw  # type: ignore[return-value]


def synthesize_scenes(
    manifest: ScenesManifest,
    output_dir: Path,
    ref_audio: Path | None,
    ref_text: str | None,
    dry_run: bool,
) -> None:
    """Sintetiza cada escena en un archivo WAV independiente listo para edición de video."""
    output_dir.mkdir(parents=True, exist_ok=True)

    if dry_run:
        print(f"[DRY-RUN] Modelo: {manifest['model']} | Autor: {manifest['author']}")
        for idx, scene in enumerate(manifest["scenes"], start=1):
            word_count = len(scene["text"].split())
            print(f"  {idx:02d}. {scene['id']}.wav ({word_count} palabras) — {scene['title']}")
        print(f"[DRY-RUN] Validación completada ({len(manifest['scenes'])} escenas listas).")
        return

    if ref_audio is None or not ref_audio.exists() or not ref_text:
        raise SystemExit(
            "Para Qwen3-TTS-12Hz-1.7B-Base (clonación de voz) debes indicar --ref-audio y --ref-text."
        )

    import soundfile as sf  # type: ignore[import-not-found]
    import torch  # type: ignore[import-not-found]
    from qwen_tts import Qwen3TTSModel  # type: ignore[import-not-found]

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if torch.cuda.is_available() else torch.float32
    model = Qwen3TTSModel.from_pretrained(
        manifest["model"],
        device_map=device,
        dtype=dtype,
    )

    for scene in manifest["scenes"]:
        wavs, sample_rate = model.generate_voice_clone(
            text=scene["text"],
            language=manifest["language"],
            ref_audio=str(ref_audio),
            ref_text=ref_text,
        )
        out_path = output_dir / f"{scene['id']}.wav"
        sf.write(str(out_path), wavs[0], sample_rate)
        print(f"[OK] Generado: {out_path}")


def main() -> None:
    default_manifest = Path(__file__).resolve().parent / "scenes_manifest.json"
    default_out = Path(__file__).resolve().parent / "output"

    parser = argparse.ArgumentParser(
        description="Genera pistas WAV por escena con Qwen3-TTS-12Hz-1.7B-Base."
    )
    parser.add_argument("--manifest", type=Path, default=default_manifest)
    parser.add_argument("--out-dir", type=Path, default=default_out)
    parser.add_argument("--ref-audio", type=Path, default=None)
    parser.add_argument("--ref-text", type=str, default=None)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    manifest = load_manifest(args.manifest)
    synthesize_scenes(
        manifest=manifest,
        output_dir=args.out_dir,
        ref_audio=args.ref_audio,
        ref_text=args.ref_text,
        dry_run=args.dry_run,
    )


if __name__ == "__main__":
    main()
