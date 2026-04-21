import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.distributions import Categorical
from torch_geometric.nn import GCNConv, global_mean_pool

class PPOWithGCNPolicy(nn.Module):
    def __init__(self, input_dim, action_dim, hidden_dim=64):
        super().__init__()

        # GCN backbone
        self.gcn1 = GCNConv(input_dim, 32)
        self.gcn2 = GCNConv(32, hidden_dim)

        # Heads
        self.policy_head = nn.Linear(hidden_dim, action_dim)
        self.value_head = nn.Linear(hidden_dim, 1)

    def forward(self, x, edge_index, batch):
        """
        x: [N, input_dim] — node features
        edge_index: [2, E] — edge list
        batch: [N] — batch assignment (e.g. all zeros if single layout)
        Returns: (dist, value)
        """
        # GCN feature extraction
        x = F.relu(self.gcn1(x, edge_index))
        x = F.relu(self.gcn2(x, edge_index))

        # Pooling across nodes
        x = global_mean_pool(x, batch)  # [B, hidden_dim]

        # Policy distribution
        logits = self.policy_head(x)
        dist = Categorical(logits=logits)

        # Value estimation
        value = self.value_head(x).squeeze(-1)

        return dist, value

    def get_action(self, x, edge_index, batch, deterministic=False):
        dist, value = self.forward(x, edge_index, batch)
        if deterministic:
            action = torch.argmax(dist.probs, dim=-1)
        else:
            action = dist.sample()
        return action, dist.log_prob(action), value, dist.entropy()
