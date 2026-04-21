from abc import ABC, abstractmethod

class BaseGenerator(ABC):
    @abstractmethod
    def generate(self, visualize_steps: bool, output_dir: str, **kwargs):
        """
        运行布局生成过程。
        参数:
            visualize_steps: 是否保存每一步图像
            output_dir: 生成过程的输出目录
            kwargs: 可选参数，如 use_wfc_core 等
        """
        pass

    @abstractmethod
    def export_attempt_log(self, path: str):
        """导出尝试放置日志（JSON）"""
        pass

    @abstractmethod
    def export_failure_log(self, path: str):
        """导出放置失败日志（JSON）"""
        pass

    @property
    @abstractmethod
    def success(self) -> bool:
        """返回是否成功生成布局"""
        pass

    @property
    @abstractmethod
    def used_fallback(self) -> bool:
        """返回是否使用了 fallback 布局"""
        pass
