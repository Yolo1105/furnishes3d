import os
import json
from typing import List, Dict, Optional

from generation.base_generator import BaseGenerator
from core.furniture import Furniture
from core.config_loader import ConfigLoader
from visualization.layout_plot import plot_layout
from core.layout_state import force_place_furniture
from generation.wfc_generator import generate_candidate_positions, penalize_candidates
from generation.sequential_wfc_generator import SequentialWFCGenerator
from common.logging_utils import generate_video_from_frames


class SequentialGenerator(BaseGenerator):
    def __init__(
        self,
        room_config: dict,
        generation_plan: List[Dict],
        max_attempts_per_furniture: int = 10,
        disable_fallback: bool = False  # ✅ 新增参数：是否禁用 fallback
    ):
        self.room_config = room_config
        self.generation_plan = generation_plan
        self.max_attempts_per_furniture = max_attempts_per_furniture
        self.disable_fallback = disable_fallback  # ✅ 记录参数状态

        self.attempt_log = []
        self.failures = []
        self._success = False
        self._used_fallback = False
        self.output_dir = None  # 必须用于导出视频
        self.disable_fallback = disable_fallback

    @property
    def success(self) -> bool:
        return self._success

    @property
    def used_fallback(self) -> bool:
        return self._used_fallback

    def generate(
        self,
        visualize_steps: bool = True,
        output_dir: str = "output/sequential_steps",
        use_wfc_core: bool = False  # ignored in this generator
    ) -> Optional[List[Furniture]]:
        os.makedirs(output_dir, exist_ok=True)
        self.output_dir = output_dir  # 为了之后导出视频

        placed_furniture = []
        uid_counter = 1000

        for task in self.generation_plan:
            f_type = task["type"]
            spec = ConfigLoader.get_furniture_spec(f_type)
            candidates = generate_candidate_positions(spec, self.room_config)
            candidates = penalize_candidates(
                candidates,
                spec,
                self.room_config,
                constraints={"avoid_window": True, "avoid_door": True}
            )

            placed = False
            for attempt_id, candidate in enumerate(candidates[: self.max_attempts_per_furniture]):
                x, y = candidate[0], candidate[1]
                furn = Furniture(
                    id=f"{f_type}_{uid_counter}",
                    x=x,
                    y=y,
                    width=spec.width,
                    height=spec.height,
                    type=f_type,
                    rotation=0,
                )
                success, reason = force_place_furniture(
                    placed_furniture, furn, allow_overlap=False
                )
                self.attempt_log.append({
                    "furniture_type": f_type,
                    "attempt_id": attempt_id,
                    "position": (x, y),
                    "success": success,
                    "reason": reason,
                })

                if success:
                    placed_furniture.append(furn)
                    uid_counter += 1
                    placed = True
                    break

            if not placed:
                self.failures.append({"type": f_type, "index": id})
                print(f"❌ Failed to place {f_type}")

                if self.disable_fallback:  # ✅ 判断是否禁用 fallback
                    self._used_fallback = False
                    self._success = False
                    return placed_furniture  # 返回已成功放置的部分即可，不 fallback

                fallback_generator = SequentialWFCGenerator(
                    room_config=self.room_config,
                    generation_plan=self.generation_plan,  # Pass the generation plan directly
                    max_attempts_per_furniture=5,
                    max_backtrack_attempts=1,
                    backtrack_window=1
                )

                # ✅ 正确传参
                fallback = fallback_generator.generate_fallback_layout(self.generation_plan)

                self._used_fallback = True
                self._success = True
                return fallback

        self._success = True
        return placed_furniture

    def export_attempt_log(self, path: str = "output/attempt_log.json") -> None:
        with open(path, "w") as f:
            json.dump(self.attempt_log, f, indent=2)
        print(f"[Log] Attempt log exported to {path}")

    def export_failure_log(self, path: str = "output/failures.json") -> None:
        with open(path, "w") as f:
            json.dump(self.failures, f, indent=2)
        print(f"[Log] Failure log exported to {path}")

    def export_video(self) -> None:
        if not self.output_dir:
            print("[Video] Skipped: No output_dir was set during generation.")
            return
        save_path = os.path.join(self.output_dir, "layout_animation.mp4")
        generate_video_from_frames(self.output_dir, save_path)
        print(f"[Video] Layout animation saved to {save_path}")
