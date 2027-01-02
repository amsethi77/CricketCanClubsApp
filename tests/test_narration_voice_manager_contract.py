from pathlib import Path

source = Path('app/static/narration_voice_manager.js').read_text(encoding='utf-8')


def section(start, end):
    return source.split(start, 1)[1].split(end, 1)[0]


def test_selection_is_english_only_and_does_not_choose_system_default():
    selection = section('function orderedVoices(accent)', 'function resolveVoices()')
    resolution = section('function resolveVoices()', 'function updateSettings(patch)')
    assert 'voices.filter(isEnglish)' in selection
    assert 'voice.default' not in selection + resolution
    assert 'normalizeLanguage' in selection
    assert 'Saved user-selected English voice is available.' in resolution


def test_accent_priority_and_voice_distinction_are_explicit():
    selection = section('function orderedVoices(accent)', 'function resolveVoices()')
    resolution = section('function resolveVoices()', 'function updateSettings(patch)')
    assert '...exact' in selection
    assert '...priority.flatMap' in selection
    assert '...otherEnglish' in selection
    assert 'usedKeys' in resolution
    assert 'selected.analyst' in resolution


def test_delayed_voice_discovery_is_bounded_and_listener_is_additive():
    waiting = section('function waitForVoices(', 'function orderedVoices(accent)')
    assert 'synth.getVoices' in waiting or 'refreshVoices()' in waiting
    assert 'addEventListener("voiceschanged"' in waiting
    assert 'setTimeout(finish, timeoutMs)' in waiting


def test_every_browser_utterance_gets_a_revalidated_explicit_voice():
    playback = section('function playBrowser(text, role, playback)', 'async function speak(text, role)')
    assert 'const current = refreshVoices().find' in playback
    assert 'utterance.voice = current' in playback
    assert 'utterance.lang = current.lang' in playback
    assert 'if (!current || !isEnglish(current))' in playback


def test_cloud_is_preferred_and_local_fallback_remains_english_only():
    playback = section('async function speak(text, role)', 'function testVoice(role)')
    assert 'if (cloud.available)' in playback
    assert 'playCloud(cleanText, role, playback)' in playback
    assert 'playBrowser(cleanText, role, playback)' in playback
    assert 'Azure Speech fallback:' in playback

