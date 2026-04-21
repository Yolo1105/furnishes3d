import torch
import torch.nn as nn
import torch.optim as optim
from torch.distributions import Categorical
import numpy as np

class MLP(nn.Module):
    def __init__(self, input_dim, output_dim, hidden_sizes=(64, 64)):
        super().__init__()
        layers = []
        prev_size = input_dim
        for size in hidden_sizes:
            layers.append(nn.Linear(prev_size, size))
            layers.append(nn.ReLU())
            prev_size = size
        layers.append(nn.Linear(prev_size, output_dim))
        self.model = nn.Sequential(*layers)

    def forward(self, x):
        return self.model(x)

class FurniturePPOAgent:
    def __init__(self, obs_dim, act_dim, lr=3e-4, gamma=0.99, eps_clip=0.2):
        self.obs_dim = obs_dim
        self.act_dim = act_dim
        self.gamma = gamma
        self.eps_clip = eps_clip

        self.actor = MLP(obs_dim, act_dim)
        self.critic = MLP(obs_dim, 1)

        self.actor_optimizer = optim.Adam(self.actor.parameters(), lr=lr)
        self.critic_optimizer = optim.Adam(self.critic.parameters(), lr=lr)

        # For on-policy buffer
        self.memory = {
            "states": [],
            "actions": [],
            "rewards": [],
            "next_states": [],
            "dones": [],
            "log_probs": []
        }

    def _flatten_state(self, state: dict) -> np.ndarray:
        grid = state["grid"]
        furn_type = state["furniture_type"]
        return np.concatenate([grid.flatten(), [furn_type]], axis=0)

    def get_action(self, state: dict):
        obs = self._flatten_state(state)
        obs_tensor = torch.FloatTensor(obs).unsqueeze(0)  # [1, obs_dim]

        logits = self.actor(obs_tensor)
        dist = Categorical(logits=logits)
        action = dist.sample()
        log_prob = dist.log_prob(action)

        return action.item(), log_prob.item()

    def store_transition(self, state, action, reward, next_state, done, log_prob):
        self.memory["states"].append(self._flatten_state(state))
        self.memory["actions"].append(action)
        self.memory["rewards"].append(reward)
        self.memory["next_states"].append(self._flatten_state(next_state))
        self.memory["dones"].append(done)
        self.memory["log_probs"].append(log_prob)

    def learn(self):
        states = torch.FloatTensor(self.memory["states"])
        actions = torch.LongTensor(self.memory["actions"])
        rewards = torch.FloatTensor(self.memory["rewards"])
        next_states = torch.FloatTensor(self.memory["next_states"])
        dones = torch.FloatTensor(self.memory["dones"])
        old_log_probs = torch.FloatTensor(self.memory["log_probs"])

        with torch.no_grad():
            values = self.critic(states).squeeze()
            next_values = self.critic(next_states).squeeze()
            returns = []
            R = next_values[-1].item()
            for r, d in zip(reversed(rewards), reversed(dones)):
                R = r + self.gamma * R * (1 - d)
                returns.insert(0, R)
            returns = torch.tensor(returns, dtype=torch.float32)
            advantages = returns - values

        # 策略更新
        logits = self.actor(states)
        dist = Categorical(logits=logits)
        new_log_probs = dist.log_prob(actions)

        ratio = torch.exp(new_log_probs - old_log_probs)
        surr1 = ratio * advantages
        surr2 = torch.clamp(ratio, 1 - self.eps_clip, 1 + self.eps_clip) * advantages
        actor_loss = -torch.min(surr1, surr2).mean()

        self.actor_optimizer.zero_grad()
        actor_loss.backward()
        self.actor_optimizer.step()

        # 值函数更新
        value_preds = self.critic(states).squeeze()
        critic_loss = nn.MSELoss()(value_preds, returns)

        self.critic_optimizer.zero_grad()
        critic_loss.backward()
        self.critic_optimizer.step()

        # 清空 buffer
        self.memory = {k: [] for k in self.memory}

        return actor_loss.item(), critic_loss.item(), advantages.mean().item()

    def save_model(self, path: str):
        torch.save({
            "actor": self.actor.state_dict(),
            "critic": self.critic.state_dict(),
            "obs_dim": self.obs_dim,
            "act_dim": self.act_dim
        }, path)
        print(f"✅ 模型已保存到 {path}")

    def load_model(self, path: str):
        state = torch.load(path)
        self.actor = MLP(state["obs_dim"], state["act_dim"])
        self.critic = MLP(state["obs_dim"], 1)  # ← 必须加上这行确保critic也一致
        self.actor.load_state_dict(state["actor"])
        self.critic.load_state_dict(state["critic"])
        self.actor.eval()
        self.critic.eval()
        print(f"✅ 模型已从 {path} 加载")
