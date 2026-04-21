# generation/propagate_utils.py
# ------------------------------------------------------------
from __future__ import annotations
import numpy as np
from typing import Tuple

# ---------- 高斯衰减 --------------------------------------------------------
def gaussian_propagate(prob: np.ndarray,
                       center_xy: Tuple[float, float],
                       meters2pix: float,
                       sigma: float = 0.6,
                       clearance: float = 0.0) -> None:
    """
    在 prob (H×W) 上原地乘以高斯核, 距离中心越近衰减越多.
    clearance       : 距离中心 < clearance 的格直接归 0
    sigma (米)      : 高斯核标准差 (≈ 家具影响半径)
    meters2pix      : 1 / GRID_SIZE
    """
    cx, cy = (np.array(center_xy) * meters2pix).astype(int)
    radius_pix = int((2 * sigma) * meters2pix) + 1

    y, x = np.ogrid[-radius_pix:radius_pix + 1, -radius_pix:radius_pix + 1]
    mask = x * x + y * y <= radius_pix * radius_pix
    kernel = np.exp(-(x ** 2 + y ** 2) /
                    (2.0 * (sigma * meters2pix) ** 2))

    h_slice = slice(max(0, cy - radius_pix), min(prob.shape[0], cy + radius_pix + 1))
    w_slice = slice(max(0, cx - radius_pix), min(prob.shape[1], cx + radius_pix + 1))

    ks = kernel[
        h_slice.start - (cy - radius_pix):h_slice.stop - (cy - radius_pix),
        w_slice.start - (cx - radius_pix):w_slice.stop - (cx - radius_pix)
    ]
    ms = mask[
        h_slice.start - (cy - radius_pix):h_slice.stop - (cy - radius_pix),
        w_slice.start - (cx - radius_pix):w_slice.stop - (cx - radius_pix)
    ]

    prob[h_slice, w_slice][ms] *= ks[ms]

    # clearance 圆心清零
    clr_pix = int(clearance * meters2pix)
    if clr_pix > 0:
        clr_slice_y = slice(max(0, cy - clr_pix), min(prob.shape[0], cy + clr_pix + 1))
        clr_slice_x = slice(max(0, cx - clr_pix), min(prob.shape[1], cx + clr_pix + 1))
        prob[clr_slice_y, clr_slice_x] = 0.0


# ---------- 信息熵 ----------------------------------------------------------
def entropy(prob: np.ndarray, eps: float = 1e-6) -> np.ndarray:
    """二元熵 H(p) = -p ln p - (1-p) ln(1-p)"""
    p = np.clip(prob, eps, 1.0 - eps)
    return -p * np.log(p) - (1.0 - p) * np.log(1.0 - p)
