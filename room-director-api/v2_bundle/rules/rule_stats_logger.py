from collections import defaultdict
import json

class RuleStatsLogger:
    def __init__(self):
        self.rule_calls = defaultdict(int)
        self.rule_success = defaultdict(int)
        self.rule_rewards = defaultdict(float)

    def record_call(self, rule_name: str):
        self.rule_calls[rule_name] += 1

    def record_success(self, rule_name: str):
        self.rule_success[rule_name] += 1

    def record_reward(self, rule_name: str, reward: float):
        self.rule_rewards[rule_name] += reward

    def summarize(self):
        print("\n📊 Rule Stats Summary:")
        for rule in self.rule_calls:
            calls = self.rule_calls[rule]
            successes = self.rule_success[rule]
            reward = self.rule_rewards[rule]
            print(f"Rule: {rule}")
            print(f"  Calls: {calls}")
            print(f"  Successes: {successes} ({successes/calls*100:.1f}% success rate)" if calls else "  No Calls")
            print(f"  Total Reward: {reward:.3f}")
            print("-" * 30)

    def dump_json(self, save_path="output/rule_stats.json"):
        summary = {
            rule: {
                "calls": self.rule_calls[rule],
                "successes": self.rule_success[rule],
                "reward": self.rule_rewards[rule]
            }
            for rule in self.rule_calls
        }
        with open(save_path, "w") as f:
            json.dump(summary, f, indent=2)
        print(f"📁 Rule stats saved to {save_path}")
