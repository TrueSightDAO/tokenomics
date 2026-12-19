"""CFR program-account branch of reconcileTreePlanting_ (option C, Gary Teh 2026-12-19).

Unsigned cfr.truesight.me plantings used to skip the farmer-liability accrual entirely; they now
book `+1 Cacao Tree - To Be Paid For` under the named `CFR Anapu Farmer Payouts` account - the same
holder the payout processor discharges against. Runs scripts/tree_planting_cfr_account_harness.mjs.
"""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SRC = (REPO / "google_app_scripts" / "1Jp8qNIBCZaRTlmOmbJoJmYnSFyXtQkUHP2Qv5uqKZpt0Ugo-e25nhASF"
       / "process_tree_planting_telegram_logs.js")
HARNESS = REPO / "scripts" / "tree_planting_cfr_account_harness.mjs"
PAYOUT = (REPO / "google_app_scripts" / "1MnAsIQAxcSfZO_hALOtMFJ4y1k4OnqeXKMwYs6xev600rPNUYepqcXsT"
          / "process_payout_event_telegram_logs.js")
LINK = (REPO / "google_app_scripts" / "1UrBgqLnnQc6PV4-gMIDh2SYwWu62wTdSrV30xk9q_eVr2UdoxdzXN38v"
        / "process_tree_planting_link.js")
ACCOUNT = "'CFR Anapu Farmer Payouts'"


def test_program_account_name_identical_in_all_three_projects():
    # Three separate Apps Script projects share no code: the literal must match by hand.
    for path in (SRC, PAYOUT, LINK):
        assert ACCOUNT in path.read_text(encoding="utf-8"), f"{path.name} lost the program account literal"


def test_both_call_sites_pass_the_payload():
    src = SRC.read_text(encoding="utf-8")
    assert src.count("reconcileTreePlanting_(contributorName, treePlantingRowNumber, contributionMade)") == 2


def test_behavioral_harness():
    node = shutil.which("node")
    if node is None:
        import pytest

        pytest.skip("node not available")
    proc = subprocess.run([node, str(HARNESS), str(SRC)], capture_output=True, text=True, cwd=str(REPO))
    assert proc.returncode == 0, f"harness failed:\n{proc.stdout}\n{proc.stderr}"
    assert "0 failed" in proc.stdout
