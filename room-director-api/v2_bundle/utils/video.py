import os
import cv2
from natsort import natsorted

def generate_video_from_frames(folder, save_path="layout.mp4", fps=1):
    images = [img for img in os.listdir(folder) if img.endswith(".png")]
    images = natsorted(images)
    if not images:
        print("No PNG images found in folder.")
        return

    first_frame = cv2.imread(os.path.join(folder, images[0]))
    height, width, _ = first_frame.shape

    out = cv2.VideoWriter(save_path, cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height))

    for image in images:
        frame = cv2.imread(os.path.join(folder, image))
        out.write(frame)

    out.release()
    print(f"[🎞️ Video] Saved to {save_path}")
