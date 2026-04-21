import os
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib import rcParams
import numpy as np

rcParams["font.family"] = "Arial"

# 缩写和全称映射
label_map = {
    "bed": "BED", "wardrobe": "WAR", "desk": "DES", "chair": "CHA",
    "sofa": "SOF", "nightstand": "NIG", "tv": "TV", "tv_stand": "TV",
    "table": "TAB", "bookshelf": "BOO", "coffee_table": "COF", "shoe_cabinet": "SHO"
}
full_name_map = {
    "BED": "Bed", "WAR": "Wardrobe", "DES": "Desk", "CHA": "Chair",
    "SOF": "Sofa", "NIG": "Nightstand", "TV": "TV Stand", "TAB": "Table",
    "BOO": "Bookshelf", "COF": "Coffee Table", "SHO": "Shoe Cabinet"
}

# 柔和的半透明淡色调色板
color_palette = [
    "#8dd3c7", "#ffffb3", "#bebada", "#fb8072", "#80b1d3",
    "#fdb462", "#b3de69", "#fccde5", "#d9d9d9", "#bc80bd",
    "#a6cee3", "#b2df8a", "#fbb4ae", "#ccebc5", "#decbe4"
]

def plot_layout(furniture_list, room_width, room_height, save_path=None, title="Room Layout", dpi=150, show=True):
    """Plot the layout of furniture in the room."""
    fig, ax = plt.subplots(figsize=(room_width / 2.0 + 4, room_height / 2.0 + 1.5), dpi=dpi)
    fig.subplots_adjust(left=0.08, right=0.75, top=0.9, bottom=0.08)  # 减少边距，缩小白边

    ax.set_xlim(0, room_width)
    ax.set_ylim(0, room_height)
    ax.set_aspect("equal")
    ax.set_facecolor("white")  # 纯白背景

    # 更清晰的网格线，虚线颜色更深
    ax.set_xticks(range(0, int(room_width) + 1))
    ax.set_yticks(range(0, int(room_height) + 1))
    ax.set_xticks([x + 0.5 for x in range(0, int(room_width))], minor=True)
    ax.set_yticks([y + 0.5 for y in range(0, int(room_height))], minor=True)
    ax.grid(which="major", color="#555555", linestyle="-", linewidth=1.0, alpha=0.8)  # 主网格线
    ax.grid(which="minor", color="#777777", linestyle="--", linewidth=0.7, alpha=0.7)  # 更深色的虚线
    
    # 坐标轴样式 - 纯黑色坐标轴和更大字号
    ax.tick_params(axis='both', labelsize=14, colors='black', width=1.2)  # 字号增加到14px
    
    # 确保坐标轴是纯黑色
    for spine in ax.spines.values():
        spine.set_color('black')  # 纯黑色坐标轴
        spine.set_linewidth(1.5)  # 保持坐标轴粗细

    # Handle both Furniture objects and dictionaries
    def get_type(item):
        return item.type if hasattr(item, 'type') else item['type']
    
    def get_x(item):
        return item.x if hasattr(item, 'x') else item['x']
    
    def get_y(item):
        return item.y if hasattr(item, 'y') else item['y']
    
    def get_width(item):
        return item.width if hasattr(item, 'width') else item['width']
    
    def get_height(item):
        return item.height if hasattr(item, 'height') else item['height']
    
    def get_rotation(item):
        return item.rotation if hasattr(item, 'rotation') else item.get('rotation', 0)

    # Get unique furniture types for color mapping
    unique_types = list({get_type(item) for item in furniture_list})
    colors = plt.cm.Set3(np.linspace(0, 1, len(unique_types)))
    type_to_color = dict(zip(unique_types, colors))

    legend_items = {}
    
    # 按面积排序，使大的家具先绘制，小的后绘制（避免小家具被大家具完全遮挡）
    sorted_furniture = sorted(furniture_list, key=lambda x: get_width(x) * get_height(x), reverse=True)

    # 第一步：绘制所有边界框
    for item in sorted_furniture:
        x, y, w, h = get_x(item), get_y(item), get_width(item), get_height(item)
        angle = get_rotation(item)
        f_type = get_type(item)
        
        # 更大更清晰的边界框，深蓝色更明显
        bbox = patches.Rectangle(
            (x - 0.3, y - 0.3), w + 0.6, h + 0.6,  # 保持边界框大小
            linewidth=1.7,  # 进一步加粗线条
            edgecolor="#0d3b75",  # 更深的蓝色边框
            facecolor="#85c1e9",  # 更深的填充色
            alpha=0.3,  # 增加不透明度
            zorder=1
        )
        
        t = plt.matplotlib.transforms.Affine2D().rotate_deg_around(x + w/2, y + h/2, angle) + ax.transData
        bbox.set_transform(t)
        ax.add_patch(bbox)

    # 第二步：绘制所有家具主体
    for item in sorted_furniture:
        x, y, w, h = get_x(item), get_y(item), get_width(item), get_height(item)
        angle = get_rotation(item)
        f_type = get_type(item)
        label = label_map.get(f_type, f_type[:3].upper())
        color = type_to_color.get(f_type, "#bbbbbb")
        legend_items[label] = full_name_map.get(label, f_type.capitalize())

        # 家具主色块 - 半透明淡色
        rect = patches.Rectangle(
            (x, y), w, h,
            linewidth=1.5,
            edgecolor="black",
            facecolor=color,
            alpha=0.7,  # 半透明效果
            zorder=2
        )
        t = plt.matplotlib.transforms.Affine2D().rotate_deg_around(x + w/2, y + h/2, angle) + ax.transData
        rect.set_transform(t)
        ax.add_patch(rect)

    # 第三步：绘制所有标签（确保在最上层，无背景色）
    for item in sorted_furniture:
        x, y, w, h = get_x(item), get_y(item), get_width(item), get_height(item)
        angle = get_rotation(item)
        f_type = get_type(item)
        label = label_map.get(f_type, f_type[:3].upper())
        
        # 纯文本标签，无背景色
        if angle == 0:
            text = ax.text(x + w / 2, y + h / 2, label,
                    fontsize=10, ha="center", va="center", weight="bold",
                    color="black", zorder=5)
        else:
            # 对于旋转的家具，确保标签也正确旋转
            t = plt.matplotlib.transforms.Affine2D().rotate_deg_around(x + w/2, y + h/2, angle) + ax.transData
            text = ax.text(x + w / 2, y + h / 2, label,
                    fontsize=10, ha="center", va="center", weight="bold",
                    color="black", zorder=5, rotation=angle)
            text.set_transform(t)

    # 改进的图例设计 - 进一步调整位置与对齐
    legend_x = room_width + 0.8
    legend_y_start = room_height * 0.8  # 调整图例起点位置靠近中部
    line_height = 0.65  # 缩小行高以增加排列紧凑度
    
    # 精确计算图例框位置以确保文字对齐
    num_items = len(sorted(legend_items.items()))
    legend_box_width = 3.8
    legend_box_height = num_items * line_height + 0.8
    legend_box_y = legend_y_start - legend_box_height + 0.3

    # 图例框
    ax.add_patch(patches.Rectangle(
        (legend_x - 0.7, legend_box_y), 
        legend_box_width, legend_box_height,
        facecolor='white', 
        edgecolor='#0d3b75',  # 与边界框颜色匹配的深蓝色
        linewidth=1.4,
        zorder=0
    ))

    # 添加图例标题
    ax.text(legend_x - 0.4, legend_y_start, "Legend:", 
            fontsize=12, weight="bold", va="bottom", ha="left")

    sorted_legend_items = sorted(legend_items.items())
    # 计算起始位置，确保所有项目都适当对齐
    start_y = legend_y_start - 0.6
    
    for i, (short, full) in enumerate(sorted_legend_items):
        y = start_y - i * line_height  # 更精确的位置计算
        color_idx = [k for k, v in label_map.items() if v == short]
        color_idx = color_idx[0] if color_idx else f_type
        color_idx = list(sorted(unique_types)).index(color_idx) if color_idx in unique_types else i
        
        # 图例项 - 方形
        ax.add_patch(patches.Rectangle(
            (legend_x - 0.3, y - 0.25), 0.5, 0.5,
            facecolor=color_palette[color_idx % len(color_palette)],
            edgecolor="#0d3b75",  # 匹配边界框的深蓝色
            linewidth=1.2
        ))
        ax.text(legend_x - 0.3, y, f"{short} → {full}", fontsize=11, va="center", ha="left")

    # 添加居中、更大的标题
    plt.suptitle(title, fontsize=18, weight="bold", y=0.95)  # 增大标题字号

    # 为整个绘图区域添加边框 - 确保是纯黑色
    for spine in ax.spines.values():
        spine.set_visible(True)
        spine.set_linewidth(1.8)  # 加粗外边框
        spine.set_edgecolor('black')  # 纯黑色边框

    if save_path:
        os.makedirs(os.path.dirname(save_path), exist_ok=True)
        plt.savefig(save_path, bbox_inches="tight", facecolor='white', 
                   pad_inches=0.3)  # 减少内边距
        plt.close()
        print(f"Layout saved to {save_path}")
    else:
        plt.tight_layout(pad=2.0)  # 减少边距
        plt.subplots_adjust(top=0.88)  # 为标题留出空间
        if show:
            plt.show()
    return fig, ax