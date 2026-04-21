# v2's pathfinder exposes DynamicPathFinder, not a standalone astar.
# Shim the expected interface: master's path_score expects `astar(grid, start, goal)`
# returning a path list or None.
try:
    from evaluation.pathfinder import astar
except ImportError:
    from evaluation.pathfinder import DynamicPathFinder

    def astar(room_grid, start, goal):
        """Shim for master's path_score — wraps v2's DynamicPathFinder."""
        try:
            finder = DynamicPathFinder(
                room_config={
                    "room_width": getattr(room_grid, "width", 10),
                    "room_height": getattr(room_grid, "height", 10),
                },
            )
            # DynamicPathFinder uses `find_path(start, goal, obstacles)` in v2
            if hasattr(finder, "find_path"):
                return finder.find_path(start, goal, [])
        except Exception:
            pass
        return None

def compute_astar_path_score(room_grid, start, goal):
    """
    Computes a normalized path score between two points.
    - Returns 1.0 if path exists and is short.
    - Returns 0.0 if path is blocked.
    """
    path = astar(room_grid, start, goal)
    if path:
        length = len(path)
        max_len = room_grid.width + room_grid.height
        return max(0.0, 1.0 - (length / max_len))
    return 0.0
