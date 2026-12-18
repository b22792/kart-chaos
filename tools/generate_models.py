#!/usr/bin/env python3
"""Generate the procedural model manifest used by Kart Chaos.

The browser game builds the same low-poly models in JavaScript/WebGL at runtime.
This Python tool emits a JSON manifest so buyers can inspect, rebrand, or port
the model proportions to Unity/Godot/Three.js without reverse-engineering code.
"""
import json
from pathlib import Path

MODELS = {
    "kart": {"role": "chibi kart with spinning/steering donut wheels, driver, scarf",
             "size": [2.4, 2.2, 3.2], "palette": ["#ff5d8f", "#ffffff", "#111827", "#ffe0bd"],
             "animations": ["wheel spin", "steer", "bank", "squash-and-stretch", "driver bob"]},
    "teacup_kart": {"role": "teacup body variant", "size": [2.3, 2.0, 2.3],
                    "palette": ["#ffffff", "#8a5a2b"]},
    "item_box": {"role": "spinning mystery item box", "size": [1.5, 1.5, 1.5],
                 "palette": ["#ff8fab", "#ffffff", "#fee440"]},
    "banana": {"role": "banana peel hazard", "size": [0.9, 0.9, 0.9], "palette": ["#fee440"]},
    "missile": {"role": "homing star missile", "size": [1.2, 1.2, 2.4],
                "palette": ["#ffffff", "#ff5d47", "#ff8fab"]},
    "coin": {"role": "collectible coin", "size": [1.04, 1.04, 0.14], "palette": ["#ffc93c"]},
    "ramp": {"role": "stunt ramp", "size": [6.4, 1.8, 7.5], "palette": ["#f72585", "#ffffff", "#ffc93c"]},
    "mushroom": {"role": "bouncy mushroom hazard", "size": [3.7, 2.7, 3.7],
                 "palette": ["#ff5d47", "#ffffff"]},
}

if __name__ == "__main__":
    out = Path(__file__).with_name("models.json")
    out.write_text(json.dumps(MODELS, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out} with {len(MODELS)} procedural models")
