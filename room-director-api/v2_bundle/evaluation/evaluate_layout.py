# evaluation/evaluate_layout.py

import json
import yaml
from core.room import Room
from core.furniture import Furniture
from rl_env.reward_function import compute_total_reward

def load_layout(file_path):
    with open(file_path, "r") as f:
        data = json.load(f)
    furniture_list = [Furniture.from_dict(f) for f in data["furniture"]]
    room = Room.from_dict(data["room"])
    return furniture_list, room

def main():
    layout_path = "examples/sample_layout.json"
    config_path = "configs/reward_config.yaml"

    furniture, room = load_layout(layout_path)

    with open(config_path, "r") as f:
        config = yaml.safe_load(f)

    total_reward = compute_total_reward(furniture, room, config)
    print(f"🧮 Total Reward: {total_reward:.2f}")

if __name__ == "__main__":
    main()
