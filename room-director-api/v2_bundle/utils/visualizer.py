import os
import imageio
import matplotlib.pyplot as plt
import matplotlib.pyplot as plt
from matplotlib.backends.backend_agg import FigureCanvasAgg as FigureCanvas
import numpy as np

def plot_reward_curve(rewards, save_path="output/reward_curve.png", window=50):
    """
    绘制奖励曲线（支持滑动平均），并保存为图片。
    :param rewards: List[float] 每轮总奖励
    :param save_path: 图片保存路径
    :param window: 滑动平均窗口大小
    """
    os.makedirs(os.path.dirname(save_path), exist_ok=True)
    
    plt.figure(figsize=(10, 4))
    plt.plot(rewards, label="Raw Reward", alpha=0.4)
    
    if len(rewards) >= window:
        smoothed = [
            sum(rewards[i-window:i]) / window
            for i in range(window, len(rewards) + 1)
        ]
        plt.plot(range(window - 1, len(rewards)), smoothed, label=f"Smoothed (window={window})", color='orange')
    
    plt.title("Reward Over Time")
    plt.xlabel("Episode")
    plt.ylabel("Reward")
    plt.legend()
    plt.grid(True)
    plt.tight_layout()
    plt.savefig(save_path)
    print(f"📈 Reward curve saved to {save_path}")
    plt.close()

def save_mp4_from_frames(frames, filename="output/ppo_run.mp4", fps=10):
    """
    将图像帧（np.ndarray）列表保存为 MP4 视频
    """
    import imageio
    import os
    if frames:
        directory = os.path.dirname(filename) or "."
        os.makedirs(directory, exist_ok=True)
        with imageio.get_writer(filename, fps=fps, format="FFMPEG") as writer:
            for frame in frames:
                writer.append_data(frame)  # 这里必须是 np.ndarray
        print(f"🎞️ MP4 saved to: {filename}")
    else:
        print("⚠️ No frames to save as MP4.")

def debug_plot(layout, save_path=None):
    """
    可视化当前家具布局（仅支持2D简图）
    layout: List[dict] with keys: x, y, width, height, type
    """
    fig, ax = plt.subplots()
    for item in layout:
        rect = plt.Rectangle(
            (item['x'], item['y']),
            item['width'],
            item['height'],
            linewidth=1,
            edgecolor='black',
            facecolor='lightblue',
            alpha=0.6
        )
        ax.add_patch(rect)
        ax.text(
            item['x'] + item['width'] / 2,
            item['y'] + item['height'] / 2,
            item.get('type', 'furniture'),
            ha='center',
            va='center',
            fontsize=8
        )

    ax.set_aspect('equal')
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    plt.title("Furniture Layout")

    if save_path:
        os.makedirs(os.path.dirname(save_path), exist_ok=True)
        plt.savefig(save_path)
        print(f"📸 Layout saved to {save_path}")
    else:
        plt.show()
