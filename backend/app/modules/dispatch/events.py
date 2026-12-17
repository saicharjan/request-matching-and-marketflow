from dataclasses import dataclass, field
from typing import Any


@dataclass(order=True)
class SimEvent:
    time_s: float
    seq: int
    event_type: str = field(compare=False)
    payload: dict[str, Any] = field(default_factory=dict, compare=False)


@dataclass(frozen=True)
class EventLogEntry:
    sim_time_s: float
    formatted_time: str
    event_type: str
    entity_id: str
    zone_id: str | None
    message: str
    details: dict[str, Any]


def format_sim_time(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    mins, secs = divmod(total, 60)
    hours, mins = divmod(mins, 60)
    if hours > 0:
        return f"{hours:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"
