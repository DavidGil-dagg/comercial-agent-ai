import pytest


@pytest.fixture
def build(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-openai-test")
    import main

    for name in (
        "LOCAL_MODEL",
        "LOCAL_MODEL_URL",
        "LOCAL_MODEL_CONTEXT",
        "LOCAL_REASONING_EFFORT",
        "OPENAI_MODEL",
        "OPENAI_REASONING_EFFORT",
    ):
        monkeypatch.delenv(name, raising=False)

    def _build(**env):
        for name, value in env.items():
            monkeypatch.setenv(name, value)
        return main.build_chat_model()

    return _build


def test_openai_is_the_default(build):
    model = build()
    assert model.model_name == "gpt-6.1-terra"
    assert model.use_responses_api is True
    assert model.reasoning == {"effort": "low"}


def test_no_reasoning_effort_for_other_openai_models(build):
    assert build(OPENAI_MODEL="gpt-4o").reasoning is None


def test_local_model_never_gets_the_openai_key(build):
    model = build(LOCAL_MODEL="mi-modelo", LOCAL_MODEL_CONTEXT="8192")
    assert model.model_name == "mi-modelo"
    assert model.openai_api_base == "http://localhost:1234/v1"
    assert model.openai_api_key.get_secret_value() == "lm-studio"
    assert model.use_responses_api is False
    assert model.profile["max_input_tokens"] == 8192
