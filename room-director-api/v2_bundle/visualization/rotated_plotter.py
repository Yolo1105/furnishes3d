import matplotlib.pyplot as plt
import matplotlib.patches as patches
import os

def plot_rotated_furniture_layout(furniture_list, room_width, room_height,
                                   save_path=None, title="Layout", dpi=150):
    """
    Visualizes layout with rotation-aware furniture boxes.

    Args:
        furniture_list: List of furniture with x, y, width, height, type, and rotation.
        room_width: Width of the room.
        room_height: Height of the room.
        save_path: Optional path to save the layout image.
        title: Title of the plot.
        dpi: Dots per inch for saved figure.
    """
    fig, ax = plt.subplots(figsize=(room_width / 2.5, room_height / 2.5), dpi=dpi)
    ax.set_xlim(0, room_width)
    ax.set_ylim(0, room_height)
    ax.set_aspect("equal")
    ax.axis("off")

    for item in furniture_list:
        x, y, w, h = item.x, item.y, item.width, item.height
        rot = getattr(item, "rotation", 0)
        color = {
            "bed": "lightblue", "wardrobe": "orange",
            "desk": "green", "chair": "red",
            "nightstand": "violet", "sofa": "gray"
        }.get(item.type, "black")

        box = patches.Rectangle((x, y), w, h, angle=rot,
                                edgecolor="black", facecolor=color, alpha=0.7)
        transform = plt.matplotlib.transforms.Affine2D().rotate_deg_around(x + w/2, y + h/2, rot) + ax.transData
        box.set_transform(transform)
        ax.add_patch(box)
        ax.text(x + w/2, y + h/2, item.type, ha="center", va="center", fontsize=6, color="black")

    ax.set_title(title)
    if save_path:
        os.makedirs(os.path.dirname(save_path), exist_ok=True)
        plt.savefig(save_path, bbox_inches="tight")
        plt.close()
    else:
        plt.show()
