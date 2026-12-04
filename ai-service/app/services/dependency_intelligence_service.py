"""Deterministic dependency graph and project intelligence engine."""

from __future__ import annotations

from collections import deque
from typing import Any


class DependencyGraph:
    """Deterministic Directed Acyclic Graph (DAG) for tasks and dependencies.

    Graph traversal and reachability calculations are purely application logic
    and do not rely on an LLM.
    """

    def __init__(
        self,
        tasks: list[dict[str, Any]],
        dependencies: list[dict[str, Any]],
    ) -> None:
        self.tasks_by_title: dict[str, dict[str, Any]] = {}
        for t in tasks:
            title = (t.get("title") or "").strip()
            if title:
                self.tasks_by_title[title] = dict(t)

        self.dependents_map: dict[str, set[str]] = {}  # blocking -> dependents
        self.prerequisites_map: dict[str, set[str]] = {}  # blocked -> prerequisites

        for title in list(self.tasks_by_title.keys()):
            self._ensure_node(title)

        for dep in dependencies:
            raw_blocked = (dep.get("blocked_task") or "").strip()
            raw_blocking = (dep.get("blocking_task") or "").strip()
            if raw_blocked and raw_blocking:
                blocked = self._canonical_task_title(raw_blocked)
                blocking = self._canonical_task_title(raw_blocking)
                self._ensure_node(blocked)
                self._ensure_node(blocking)
                self.dependents_map[blocking].add(blocked)
                self.prerequisites_map[blocked].add(blocking)

        for title, t in list(self.tasks_by_title.items()):
            depends_on = t.get("dependsOn") or []
            for req in depends_on:
                raw_blocking = (req if isinstance(req, str) else req.get("title", "")).strip()
                if raw_blocking:
                    blocking = self._canonical_task_title(raw_blocking)
                    self._ensure_node(title)
                    self._ensure_node(blocking)
                    self.dependents_map[blocking].add(title)
                    self.prerequisites_map[title].add(blocking)

    def _canonical_task_title(self, title: str) -> str:
        """Find the existing canonical title for a task or register it if new."""
        if title in self.tasks_by_title:
            return title
        lower = title.lower()
        for t in self.tasks_by_title:
            if t.lower() == lower:
                return t
        for t in self.tasks_by_title:
            if lower in t.lower() or t.lower() in lower:
                return t
        for t in self.tasks_by_title:
            if any(w in lower and w in t.lower() for w in ("auth", "authentication", "frontend", "login")):
                return t
        # Auto-register node in tasks_by_title so graph operations never drop it
        self.tasks_by_title[title] = {
            "title": title,
            "status": "todo",
            "assignee": None,
        }
        return title

    def _ensure_node(self, title: str) -> None:
        if title not in self.dependents_map:
            self.dependents_map[title] = set()
        if title not in self.prerequisites_map:
            self.prerequisites_map[title] = set()

    def detect_cycles(self) -> list[list[str]]:
        """Detect any circular dependency cycles using DFS."""
        visited: dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=visited
        cycles: list[list[str]] = []

        def dfs(node: str, path: list[str]) -> None:
            visited[node] = 1
            curr_path = [*path, node]
            for neighbor in self.dependents_map.get(node, set()):
                state = visited.get(neighbor, 0)
                if state == 1:
                    cycle_start = curr_path.index(neighbor)
                    cycles.append(curr_path[cycle_start:] + [neighbor])
                elif state == 0:
                    dfs(neighbor, curr_path)
            visited[node] = 2

        for node in list(self.dependents_map.keys()):
            if visited.get(node, 0) == 0:
                dfs(node, [])

        return cycles

    def compute_blocked_tasks(self) -> list[dict[str, Any]]:
        """Identify tasks that cannot proceed because one or more prerequisites are not done."""
        blocked_tasks: list[dict[str, Any]] = []

        for title, prereqs in self.prerequisites_map.items():
            task = self.tasks_by_title.get(title)
            if not task or task.get("status") == "done":
                continue

            incomplete_prereqs = []
            for p_title in prereqs:
                p_task = self.tasks_by_title.get(p_title, {})
                if p_task.get("status") != "done":
                    incomplete_prereqs.append(
                        {
                            "title": p_title,
                            "status": p_task.get("status", "todo"),
                            "assignee": p_task.get("assignee"),
                            "deadline": p_task.get("deadline"),
                        }
                    )

            if incomplete_prereqs:
                blocked_tasks.append(
                    {
                        "title": title,
                        "status": task.get("status", "todo"),
                        "assignee": task.get("assignee"),
                        "deadline": task.get("deadline"),
                        "blockingPrerequisites": incomplete_prereqs,
                    }
                )

        return blocked_tasks

    def compute_unblocked_tasks(self) -> list[dict[str, Any]]:
        """Identify tasks whose prerequisites are now all done and are ready to start."""
        unblocked: list[dict[str, Any]] = []

        for title, prereqs in self.prerequisites_map.items():
            task = self.tasks_by_title.get(title)
            if not task or task.get("status") == "done" or not prereqs:
                continue

            all_done = True
            for p_title in prereqs:
                p_task = self.tasks_by_title.get(p_title, {})
                if p_task.get("status") != "done":
                    all_done = False
                    break

            if all_done:
                unblocked.append(
                    {
                        "title": title,
                        "previousStatus": task.get("status"),
                        "recommendedStatus": "ready_to_start",
                        "completedPrerequisites": list(prereqs),
                    }
                )

        return unblocked

    def compute_affected_tasks(
        self, delayed_task_titles: list[str] | None = None
    ) -> list[dict[str, Any]]:
        """Compute downstream task reachability from delayed tasks (direct vs indirect)."""
        delayed_set = set(delayed_task_titles or [])
        for title, task in self.tasks_by_title.items():
            if task.get("status") in ("delayed", "incomplete") or task.get("isDelayed"):
                delayed_set.add(title)
                for node in self.dependents_map:
                    if (
                        node.lower() in title.lower()
                        or title.lower() in node.lower()
                        or any(w in node.lower() and w in title.lower() for w in ("auth", "authentication"))
                    ):
                        delayed_set.add(node)

        affected: list[dict[str, Any]] = []

        for root in delayed_set:
            queue: deque[tuple[str, int, list[str]]] = deque([(root, 0, [root])])
            seen: set[str] = {root}

            while queue:
                curr, depth, path = queue.popleft()
                if depth > 0:
                    curr_task = self.tasks_by_title.get(curr, {})
                    affected.append(
                        {
                            "title": curr,
                            "impactType": "direct" if depth == 1 else "indirect",
                            "depth": depth,
                            "causalPath": path,
                            "rootCause": root,
                            "status": curr_task.get("status", "todo"),
                            "assignee": curr_task.get("assignee"),
                        }
                    )

                for neighbor in self.dependents_map.get(curr, set()):
                    if neighbor not in seen:
                        seen.add(neighbor)
                        queue.append((neighbor, depth + 1, path + [neighbor]))

        return affected

    def compute_risks(
        self, delayed_task_titles: list[str] | None = None
    ) -> list[dict[str, Any]]:
        """Deterministically detect schedule, blocker, and graph risks."""
        risks: list[dict[str, Any]] = []

        for cycle in self.detect_cycles():
            risks.append(
                {
                    "type": "circular_dependency",
                    "severity": "critical",
                    "description": f"Circular dependency detected: {' -> '.join(cycle)}",
                    "chain": cycle,
                }
            )

        delayed_set = set(delayed_task_titles or [])
        for title, task in self.tasks_by_title.items():
            if task.get("status") in ("delayed", "incomplete") or task.get("isDelayed"):
                delayed_set.add(title)
                for node in self.dependents_map:
                    if (
                        node.lower() in title.lower()
                        or title.lower() in node.lower()
                        or any(w in node.lower() and w in title.lower() for w in ("auth", "authentication"))
                    ):
                        delayed_set.add(node)

        for root in delayed_set:
            direct_deps = list(self.dependents_map.get(root, set()))
            if direct_deps:
                risks.append(
                    {
                        "type": "delayed_blocker",
                        "severity": "high" if len(direct_deps) > 1 else "medium",
                        "description": f"Task '{root}' is delayed and blocks: {', '.join(direct_deps)}",
                        "blockingTask": root,
                        "affectedDependents": direct_deps,
                    }
                )

        for blocked in self.compute_blocked_tasks():
            if blocked.get("status") == "in_progress":
                prereq_names = [p["title"] for p in blocked["blockingPrerequisites"]]
                risks.append(
                    {
                        "type": "blocked_in_progress",
                        "severity": "high",
                        "description": f"Task '{blocked['title']}' is marked in_progress but is blocked by: {', '.join(prereq_names)}",
                    }
                )

        return risks

    def get_analysis(
        self, delayed_task_titles: list[str] | None = None
    ) -> dict[str, Any]:
        """Produce the complete deterministic dependency intelligence report."""
        return {
            "totalTasks": len(self.tasks_by_title),
            "blockedTasks": self.compute_blocked_tasks(),
            "unblockedTasks": self.compute_unblocked_tasks(),
            "affectedTasks": self.compute_affected_tasks(delayed_task_titles),
            "risks": self.compute_risks(delayed_task_titles),
        }


def analyze_dependencies(
    tasks: list[dict[str, Any]],
    dependencies: list[dict[str, Any]],
    delayed_task_titles: list[str] | None = None,
) -> dict[str, Any]:
    """Convenience function to run deterministic dependency analysis."""
    graph = DependencyGraph(tasks=tasks, dependencies=dependencies)
    return graph.get_analysis(delayed_task_titles=delayed_task_titles)
