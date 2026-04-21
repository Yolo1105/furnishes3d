import matplotlib.pyplot as plt
import os
import numpy as np
from typing import List, Callable, Any
from reward_components import (
    clearance,
    alignment,
    window_bonus,
    rotation_bonus,
    path_score,
    relation_rewards
)

REWARD_FN_MAP = {
    "clearance_weight": clearance.clearance_reward,
    "alignment_weight": alignment.alignment_reward,
    "window_weight": window_bonus.window_bonus_reward,
    "rotation_weight": rotation_bonus.rotation_bonus_reward,
    "path_weight": path_score.path_score_reward,
    "near_weight": relation_rewards.nightstand_bed_reward,
    "face_weight": relation_rewards.facing_reward
}

def plot_reward_heatmap(furniture, room_cfg, reward_name, save_path):
    room_w = room_cfg["room_width"]
    room_h = room_cfg["room_height"]

    if reward_name not in REWARD_FN_MAP:
        raise ValueError(f"Unsupported reward: {reward_name}")

    reward_fn = REWARD_FN_MAP[reward_name]

    fig, ax = plt.subplots(figsize=(8, 6))
    values = []

    for f in furniture:
        score = reward_fn(furniture, room_cfg, focus_furniture=f)
        values.append(score)
        ax.text(f.x, f.y, f"{score:.2f}", ha='center', va='center', fontsize=8, color='black')

    xs = [f.x for f in furniture]
    ys = [f.y for f in furniture]

    scatter = ax.scatter(xs, ys, c=values, cmap="viridis", s=200, edgecolor="black")
    ax.set_title(f"Heatmap: {reward_name}")
    ax.set_xlim(0, room_w)
    ax.set_ylim(0, room_h)
    fig.colorbar(scatter, ax=ax, label="Reward Value")
    plt.tight_layout()
    plt.savefig(save_path)
    plt.close()

def plot_reward_breakdown(layout: List[Any], reward_fn: Callable, save_path: str):
    """
    可视化每件家具的 reward 值
    """
    rewards = []
    labels = []

    for f in layout:
        try:
            score = reward_fn(f.room, layout, f)  # 假设 reward_fn 接受 room, list, current
        except Exception as e:
            print(f"[⚠️ Error] Reward on {f.name}: {e}")
            score = 0
        rewards.append(score)
        labels.append(getattr(f, "name", f"f{len(rewards)}"))

    fig, ax = plt.subplots(figsize=(12, 6))
    ax.bar(labels, rewards, color="skyblue")
    ax.set_title("Per-Furniture Reward Breakdown")
    ax.set_ylabel("Reward")
    ax.set_xlabel("Furniture")

    os.makedirs(os.path.dirname(save_path), exist_ok=True)
    plt.xticks(rotation=45)
    plt.tight_layout()
    plt.savefig(save_path)
    plt.close()
    print(f"[✅ Saved] Reward breakdown → {save_path}")


def plot_episode_rewards(episode_rewards: List[float], save_path: str):
    """
    可视化 PPO episode 内每步 reward 值变化趋势
    """
    fig, ax = plt.subplots(figsize=(10, 4))
    ax.plot(range(len(episode_rewards)), episode_rewards, marker='o', linestyle='-')
    ax.set_title("PPO Episode Reward Curve")
    ax.set_xlabel("Step (Furniture index)")
    ax.set_ylabel("Reward")
    ax.grid(True)

    os.makedirs(os.path.dirname(save_path), exist_ok=True)
    plt.tight_layout()
    plt.savefig(save_path)
    plt.close()
    print(f"[✅ Saved] Episode reward curve → {save_path}")
