"""Integration tests for the MeetMind End-to-End Meeting Intelligence Pipeline."""

import json
import os
import sys
import tempfile
import unittest
from io import StringIO
from pathlib import Path
from unittest.mock import patch

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.pipeline import (
    MeetingIntelligencePipeline,
    main,
    print_execution_trace,
)
from app.services.context_retrieval_service import InMemoryProjectStateProvider
from app.services.meeting_memory_service import InMemoryVectorStore


class MeetingIntelligencePipelineTests(unittest.TestCase):
    """Test suite verifying all 11 stages of the pipeline and cross-meeting continuity."""

    def test_pipeline_single_run_generates_all_stage_artifacts(self):
        """Verify meeting-001 executes all 11 stages and creates all 10 artifact files."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            out_dir = Path(tmp_dir) / "meeting-001"
            pipeline = MeetingIntelligencePipeline(live=False, dry_run=True)

            trace = pipeline.run(
                meeting_identifier="meeting-001",
                project_id="project-meetmind-alpha",
                output_dir=out_dir,
            )

            # Check trace structure
            self.assertEqual(trace["meetingIdentifier"], "meeting-001")
            self.assertEqual(trace["projectId"], "project-meetmind-alpha")
            self.assertIn("stages", trace)

            stages = trace["stages"]
            expected_stages = [
                "1_load_meeting",
                "2_analyze_meeting",
                "3_validate_output",
                "4_save_context",
                "5_update_project_state",
                "6_store_semantic_memory",
                "7_retrieve_historical_context",
                "8_jira_dry_run",
                "9_calculate_dependencies",
                "10_identify_affected_users",
                "11_generate_personalized_summaries",
            ]
            for stage_key in expected_stages:
                self.assertIn(stage_key, stages, f"Missing stage {stage_key} in trace")

            self.assertTrue(stages["3_validate_output"]["valid"])
            self.assertTrue(stages["6_store_semantic_memory"]["storedChunkCount"] > 0)
            self.assertTrue(stages["8_jira_dry_run"]["dryRun"])
            self.assertTrue(stages["11_generate_personalized_summaries"]["generatedCount"] > 0)

            # Check that all 10 artifact files are saved on disk
            expected_files = [
                "01_normalized_meeting.json",
                "02_meeting_analysis.json",
                "03_persisted_context.json",
                "04_semantic_memory.json",
                "05_retrieved_context.json",
                "06_jira_dry_run.json",
                "07_dependency_intelligence.json",
                "08_affected_users.json",
                "09_personalized_summaries.json",
                "pipeline_execution_trace.json",
            ]
            for file_name in expected_files:
                file_path = out_dir / file_name
                self.assertTrue(file_path.exists(), f"Expected artifact {file_name} was not created")
                with file_path.open("r", encoding="utf-8") as f:
                    content = json.load(f)
                    self.assertIsNotNone(content)

            # Check content specific validations
            with (out_dir / "01_normalized_meeting.json").open("r", encoding="utf-8") as f:
                meeting_json = json.load(f)
                self.assertEqual(meeting_json["meetingId"], "meeting-001")
                self.assertIn("Authentication delivery planning", meeting_json["title"])

            with (out_dir / "06_jira_dry_run.json").open("r", encoding="utf-8") as f:
                jira_json = json.load(f)
                self.assertTrue(jira_json["dryRun"])
                self.assertTrue(len(jira_json["createdIssues"]) > 0)

            with (out_dir / "08_affected_users.json").open("r", encoding="utf-8") as f:
                affected = json.load(f)
                self.assertIsInstance(affected, list)
                self.assertTrue(len(affected) > 0)

    def test_pipeline_multi_meeting_continuity(self):
        """Verify cross-meeting intelligence continuity between Meeting 1 and Meeting 2."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            shared_vector_store = InMemoryVectorStore()
            shared_state_provider = InMemoryProjectStateProvider()

            pipeline = MeetingIntelligencePipeline(
                live=False,
                dry_run=True,
                vector_store=shared_vector_store,
                project_state_provider=shared_state_provider,
            )

            # Run Meeting 1
            m1_dir = Path(tmp_dir) / "meeting-001"
            trace_m1 = pipeline.run("meeting-001", output_dir=m1_dir)
            self.assertEqual(trace_m1["stages"]["1_load_meeting"]["meetingId"], "meeting-001")

            # Run Meeting 2 with shared memory & state
            m2_dir = Path(tmp_dir) / "meeting-002"
            trace_m2 = pipeline.run("meeting-002", output_dir=m2_dir)

            # Meeting 2 must retrieve historical memory chunks from Meeting 1
            m2_retrieved = trace_m2["stages"]["7_retrieve_historical_context"]
            self.assertGreater(m2_retrieved["historicalChunkCount"], 0)
            self.assertIn("meeting-001", m2_retrieved["historicalMeetingIds"])

            # Meeting 2 dependency intelligence detects blocked & affected tasks
            m2_deps = trace_m2["stages"]["9_calculate_dependencies"]
            self.assertGreater(m2_deps["blockedTaskCount"], 0)
            self.assertGreater(m2_deps["affectedTaskCount"], 0)
            self.assertGreater(m2_deps["riskCount"], 0)

            # Meeting 2 affected users detection
            m2_affected = trace_m2["stages"]["10_identify_affected_users"]
            self.assertGreater(m2_affected["affectedUserCount"], 0)

            # Inspect affected users details
            with (m2_dir / "08_affected_users.json").open("r", encoding="utf-8") as f:
                affected_users = json.load(f)
                affected_names = {u["name"] for u in affected_users}
                self.assertIn("Priya Nair", affected_names)
                self.assertIn("Omar Khan", affected_names)

                priya = next(u for u in affected_users if u["name"] == "Priya Nair")
                self.assertIn("work_directly_blocked", priya["reasons"])

                omar = next(u for u in affected_users if u["name"] == "Omar Khan")
                self.assertIn("qa_regression_testing_window_impact", omar["reasons"])

            # Run Meeting 3
            m3_dir = Path(tmp_dir) / "meeting-003"
            trace_m3 = pipeline.run("meeting-003", output_dir=m3_dir)
            self.assertEqual(trace_m3["stages"]["1_load_meeting"]["meetingId"], "meeting-003")
            m3_retrieved = trace_m3["stages"]["7_retrieve_historical_context"]
            self.assertGreater(m3_retrieved["historicalChunkCount"], 0)

    def test_print_execution_trace(self):
        """Verify print_execution_trace formats visual output without error."""
        pipeline = MeetingIntelligencePipeline(live=False, dry_run=True)
        with tempfile.TemporaryDirectory() as tmp_dir:
            trace = pipeline.run("meeting-002", output_dir=Path(tmp_dir) / "m2")
            captured = StringIO()
            with patch("sys.stdout", captured):
                print_execution_trace(trace)
            output = captured.getvalue()

            self.assertIn("MEETMIND END-TO-END MEETING INTELLIGENCE PIPELINE", output)
            self.assertIn("[Stage  1/11] Loaded Meeting", output)
            self.assertIn("[Stage  2/11] Analyzed Meeting", output)
            self.assertIn("[Stage  3/11] Validated Output", output)
            self.assertIn("[Stage  4/11] Saved Meeting Context", output)
            self.assertIn("[Stage  5/11] Updated Project State", output)
            self.assertIn("[Stage  6/11] Stored Semantic Memory", output)
            self.assertIn("[Stage  7/11] Retrieved Historical Context", output)
            self.assertIn("[Stage  8/11] Jira Dry-Run Sync", output)
            self.assertIn("[Stage  9/11] Calculated Dependencies", output)
            self.assertIn("[Stage 10/11] Identified Affected Users", output)
            self.assertIn("[Stage 11/11] Generated Personalized Summaries", output)
            self.assertIn("EXECUTION FLOW:", output)

    def test_cli_main_execution(self):
        """Verify CLI main entry point executes cleanly."""
        test_args = ["pipeline.py", "--meeting", "meeting-002", "--project", "test-project"]
        with patch.object(sys, "argv", test_args):
            captured = StringIO()
            with patch("sys.stdout", captured):
                main()
            output = captured.getvalue()
            self.assertIn("MEETMIND END-TO-END MEETING INTELLIGENCE PIPELINE", output)
            self.assertIn("Stage 11/11", output)


if __name__ == "__main__":
    unittest.main()
