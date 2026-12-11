import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict, Tuple


class LoginRateLimiter:
    """In-memory sliding-window rate limiter with lockout for brute-force defense."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 300, lockout_seconds: int = 900):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self.lockout_seconds = lockout_seconds
        self._attempts: Dict[str, Deque[float]] = defaultdict(deque)
        self._lockouts: Dict[str, float] = {}
        self._lock = Lock()

    def _prune(self, key: str, now: float) -> None:
        q = self._attempts[key]
        cutoff = now - self.window_seconds
        while q and q[0] < cutoff:
            q.popleft()
        if not q:
            self._attempts.pop(key, None)

    def check_allowed(self, key: str) -> Tuple[bool, int]:
        now = time.monotonic()
        with self._lock:
            locked_until = self._lockouts.get(key)
            if locked_until and now < locked_until:
                return False, int(locked_until - now) + 1
            if locked_until and now >= locked_until:
                self._lockouts.pop(key, None)
            self._prune(key, now)
            return True, 0

    def record_failure(self, key: str) -> Tuple[bool, int]:
        now = time.monotonic()
        with self._lock:
            self._prune(key, now)
            q = self._attempts[key]
            q.append(now)
            if len(q) >= self.max_attempts:
                self._lockouts[key] = now + self.lockout_seconds
                self._attempts.pop(key, None)
                return False, self.lockout_seconds
            return True, 0

    def record_success(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)
            self._lockouts.pop(key, None)

    def reset_all(self) -> None:
        with self._lock:
            self._attempts.clear()
            self._lockouts.clear()


class APIRateLimiter:
    """General sliding-window rate limiter per client IP / session."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_and_record(self, key: str) -> Tuple[bool, int]:
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            cutoff = now - self.window_seconds
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                retry_after = int(self.window_seconds - (now - q[0])) + 1
                return False, max(1, retry_after)
            q.append(now)
            return True, 0
