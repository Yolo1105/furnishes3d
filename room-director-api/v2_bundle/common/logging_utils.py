import logging
import cv2
import os
from natsort import natsorted
from glob import glob

def setup_logger(name: str = "furniture_layout", level=logging.INFO) -> logging.Logger:
    """Set up and return a logger."""
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter('[%(asctime)s] [%(levelname)s] %(message)s')
        handler.setFormatter(formatter)
        logger.addHandler(handler)
        logger.setLevel(level)
    return logger

def generate_video_from_frames(frame_dir: str, save_path: str, fps: int = 2) -> None:
    """
    从 frame_dir 中的所有 PNG 帧生成 MP4 视频。

    Args:
        frame_dir (str): 包含帧图像的文件夹路径
        save_path (str): 输出的视频路径
        fps (int): 视频帧率
    """
    frame_files = natsorted(glob(os.path.join(frame_dir, "*.png")))
    if not frame_files:
        print(f"[Video] ⚠️ 没有在 {frame_dir} 中找到 PNG 帧，跳过视频生成。")
        return

    # 读取第一帧的大小设定视频尺寸
    frame = cv2.imread(frame_files[0])
    height, width, _ = frame.shape
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    video_writer = cv2.VideoWriter(save_path, fourcc, fps, (width, height))

    for frame_file in frame_files:
        frame = cv2.imread(frame_file)
        video_writer.write(frame)

    video_writer.release()
    print(f"[Video] Layout animation saved to {save_path}")