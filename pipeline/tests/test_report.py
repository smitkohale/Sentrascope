from sentrascope_pipeline import cli, state
from sentrascope_pipeline.report import summarize


def test_summary_before_any_run(data_dir):
    assert "No run recorded yet." in summarize(data_dir)


def test_summary_escapes_table_breaking_characters(data_dir):
    current = {"sources": {}}
    state.record(current, "openaq", status="error", now=cli.utc_now(), message="HTTP 500 | retry\nlater")
    state.save(data_dir, current)
    text = summarize(data_dir)
    assert "HTTP 500 \\| retry later" in text
    assert "nagpur_daily" not in text  # no exports yet


def test_summary_command_prints_markdown(data_dir, capsys):
    assert cli.main(["summary", "--data-dir", str(data_dir)]) == 0
    assert capsys.readouterr().out.startswith("## SentraScope pipeline")
