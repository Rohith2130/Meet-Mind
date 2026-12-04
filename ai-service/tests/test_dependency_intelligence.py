import json
import sys
import unittest
from pathlib import Path

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.services.dependency_intelligence_service import (  # noqa: E402
    DependencyGraph,
    analyze_dependencies,
)
from app.tools.dependency_tools import get_dependency_analysis  # noqa: E402


class DependencyIntelligenceTests(unittest.TestCase):
    def test_direct_dependency_detects_blocked_task(self):
        tasks = [
            {"title": "T101 Authentication", "status": "in_progress", "assignee": "Rahul"},
            {"title": "T102 Frontend Integration", "status": "todo", "assignee": "Priya"},
        ]
        dependencies = [
            {"blocked_task": "T102 Frontend Integration", "blocking_task": "T101 Authentication"}
        ]

        result = analyze_dependencies(tasks, dependencies)

        self.assertEqual(len(result["blockedTasks"]), 1)
        blocked = result["blockedTasks"][0]
        self.assertEqual(blocked["title"], "T102 Frontend Integration")
        self.assertEqual(blocked["blockingPrerequisites"][0]["title"], "T101 Authentication")
        self.assertEqual(len(result["unblockedTasks"]), 0)

    def test_chained_dependency_calculates_direct_and_indirect_reachability(self):
        tasks = [
            {"title": "T101 Authentication", "status": "delayed", "assignee": "Rahul"},
            {"title": "T102 Frontend Integration", "status": "blocked", "assignee": "Priya"},
            {"title": "T103 Testing", "status": "todo", "assignee": "Omar"},
        ]
        dependencies = [
            {"blocked_task": "T102 Frontend Integration", "blocking_task": "T101 Authentication"},
            {"blocked_task": "T103 Testing", "blocking_task": "T102 Frontend Integration"},
        ]

        result = analyze_dependencies(tasks, dependencies)

        # Both T102 and T103 are affected downstream
        self.assertEqual(len(result["affectedTasks"]), 2)

        direct = next(t for t in result["affectedTasks"] if t["title"] == "T102 Frontend Integration")
        self.assertEqual(direct["impactType"], "direct")
        self.assertEqual(direct["depth"], 1)
        self.assertEqual(direct["causalPath"], ["T101 Authentication", "T102 Frontend Integration"])

        indirect = next(t for t in result["affectedTasks"] if t["title"] == "T103 Testing")
        self.assertEqual(indirect["impactType"], "indirect")
        self.assertEqual(indirect["depth"], 2)
        self.assertEqual(
            indirect["causalPath"],
            ["T101 Authentication", "T102 Frontend Integration", "T103 Testing"],
        )

    def test_completed_dependency_transitions_task_to_unblocked(self):
        tasks = [
            {"title": "T101 Authentication", "status": "done", "assignee": "Rahul"},
            {"title": "T102 Frontend Integration", "status": "blocked", "assignee": "Priya"},
        ]
        dependencies = [
            {"blocked_task": "T102 Frontend Integration", "blocking_task": "T101 Authentication"}
        ]

        result = analyze_dependencies(tasks, dependencies)

        self.assertEqual(len(result["blockedTasks"]), 0)
        self.assertEqual(len(result["unblockedTasks"]), 1)
        unblocked = result["unblockedTasks"][0]
        self.assertEqual(unblocked["title"], "T102 Frontend Integration")
        self.assertEqual(unblocked["recommendedStatus"], "ready_to_start")
        self.assertEqual(unblocked["completedPrerequisites"], ["T101 Authentication"])

    def test_delayed_dependency_flags_schedule_risk(self):
        tasks = [
            {"title": "T101 Authentication", "status": "delayed", "assignee": "Rahul"},
            {"title": "T102 Frontend Integration", "status": "blocked", "assignee": "Priya"},
        ]
        dependencies = [
            {"blocked_task": "T102 Frontend Integration", "blocking_task": "T101 Authentication"}
        ]

        result = analyze_dependencies(tasks, dependencies)

        self.assertTrue(len(result["risks"]) > 0)
        delayed_risk = next(r for r in result["risks"] if r["type"] == "delayed_blocker")
        self.assertEqual(delayed_risk["blockingTask"], "T101 Authentication")
        self.assertIn("T102 Frontend Integration", delayed_risk["affectedDependents"])

    def test_multiple_dependents_all_get_blocked_and_unblocked_together(self):
        tasks = [
            {"title": "T101 Authentication", "status": "delayed", "assignee": "Rahul"},
            {"title": "T102 Frontend Integration", "status": "blocked", "assignee": "Priya"},
            {"title": "T104 API Documentation", "status": "blocked", "assignee": "Elena"},
        ]
        dependencies = [
            {"blocked_task": "T102 Frontend Integration", "blocking_task": "T101 Authentication"},
            {"blocked_task": "T104 API Documentation", "blocking_task": "T101 Authentication"},
        ]

        result = analyze_dependencies(tasks, dependencies)
        self.assertEqual(len(result["blockedTasks"]), 2)
        self.assertEqual(len(result["affectedTasks"]), 2)

        # Complete T101
        tasks[0]["status"] = "done"
        resolved = analyze_dependencies(tasks, dependencies)
        self.assertEqual(len(resolved["blockedTasks"]), 0)
        self.assertEqual(len(resolved["unblockedTasks"]), 2)

    def test_cycle_detection_handles_circular_dependencies_safely(self):
        tasks = [
            {"title": "Task A", "status": "todo"},
            {"title": "Task B", "status": "todo"},
        ]
        dependencies = [
            {"blocked_task": "Task B", "blocking_task": "Task A"},
            {"blocked_task": "Task A", "blocking_task": "Task B"},
        ]

        graph = DependencyGraph(tasks, dependencies)
        cycles = graph.detect_cycles()
        self.assertEqual(len(cycles), 1)
        self.assertIn("Task A", cycles[0])
        self.assertIn("Task B", cycles[0])

        analysis = graph.get_analysis()
        cycle_risks = [r for r in analysis["risks"] if r["type"] == "circular_dependency"]
        self.assertEqual(len(cycle_risks), 1)

    def test_strands_dependency_analysis_tool(self):
        output = get_dependency_analysis(
            project_id="project-meetmind-alpha",
            meeting_id="meeting-001",
        )
        self.assertIsInstance(output, str)
        data = json.loads(output)
        self.assertEqual(data["projectId"], "project-meetmind-alpha")
        self.assertIn("blockedTasks", data)
        self.assertIn("unblockedTasks", data)
        self.assertIn("affectedTasks", data)
        self.assertIn("risks", data)


if __name__ == "__main__":
    unittest.main()
