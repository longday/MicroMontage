#!/usr/bin/env python3
"""Local Resolve Studio bridge. Start Resolve with local scripting enabled.

  python3 tools/resolve.py status
  python3 tools/resolve.py create PROJECT/edit/PLAN.json
  python3 tools/resolve.py preview PROJECT/edit/PLAN.json NAME START FRAMES

Plan: {"base":"previews/rough.mp4", "audio":"edit/music.wav",
       "cuts":[[0,120],[168,300]], "layers":[{"name":"Face",
       "file":"edit/face.mov", "start":24}]}
Paths are relative to PROJECT. Cuts are half-open source frame intervals.
Layers use timeline frames and full-size alpha movies. Audio spans the cut.
Preview writes a new MP4 in previews; never opens or replaces a project.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import time


FORMAT = {'timelineFrameRate': '24', 'timelineResolutionWidth': '1080',
          'timelineResolutionHeight': '1920'}


def require(value, message):
    if not value:
        raise ValueError(message)
    return value


def connect():
    api = os.getenv('RESOLVE_SCRIPT_API')
    if not api and sys.platform == 'darwin':
        api = '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting'
    if api:
        sys.path.append(str(Path(api) / 'Modules'))
    import DaVinciResolveScript
    app = require(DaVinciResolveScript.scriptapp('Resolve'), 'Start Resolve Studio and check local scripting access')
    manager = app.GetProjectManager()
    require(manager.GetCurrentDatabase()['DbType'] == 'Disk', 'Select a local Disk library')
    return app, manager


def probe(path, kind):
    result = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', kind + ':0',
                                      '-show_streams', '-of', 'json', str(path)])
    stream = require(json.loads(result)['streams'], f'Missing {kind} stream: {path}')[0]
    if kind == 'a':
        return round(float(stream['duration']) * 24)
    require((stream['width'], stream['height'], stream['avg_frame_rate']) == (1080, 1920, '24/1'),
            f'Expected 1080x1920 at 24 fps: {path}')
    return int(stream['nb_frames'])


def read_plan(path):
    root = path.resolve(strict=True).parent.parent
    title = json.loads((root / 'project.json').read_text())['title']
    plan = json.loads(path.read_text())
    layers = plan['layers']
    files = []
    for name in [plan['base'], plan['audio'], *(layer['file'] for layer in layers)]:
        file = (root / name).resolve(strict=True)
        require(file.is_file() and root in file.parents, 'Media outside project')
        files.append(file)
    frames = probe(files[0], 'v')
    total = 0
    for first, end in plan['cuts']:
        require(type(first) is int and type(end) is int and 0 <= first < end <= frames, 'Invalid cut')
        total += end - first
    require(total and probe(files[1], 'a') == total, 'Audio duration must match timeline')
    for layer, file in zip(layers, files[2:]):
        layer['frames'] = probe(file, 'v')
        start = layer['start']
        require(layer['name'] and type(start) is int and 0 <= start <= total - layer['frames'], 'Invalid layer')
    return root, title, plan, files, total


def fusion(item):
    comp = require(item.AddFusionComp(), 'Cannot add Fusion composition')
    comp.Lock()
    try:
        source = require(comp.FindTool('MediaIn1'), 'Missing MediaIn')
        output = require(comp.FindTool('MediaOut1'), 'Missing MediaOut')
        grade = require(comp.AddTool('BrightnessContrast', 2, 1), 'Cannot add grade')
        blur = require(comp.AddTool('Blur', 4, 1), 'Cannot add blur')
        blur.SetInput('XBlurSize', 0.0)
        for node, upstream in [(grade, source), (blur, grade), (output, blur)]:
            require(node.ConnectInput('Input', upstream), 'Cannot connect Fusion nodes')
    finally:
        comp.Unlock()


def create(manager, title, plan, files, total):
    require(title not in manager.GetProjectListInCurrentFolder(), 'Project already exists')
    current = manager.GetCurrentProject()
    if current:
        folder = current.GetMediaPool().GetRootFolder()
        require(current.GetName() == 'Untitled Project' and not current.GetTimelineCount()
                and not folder.GetClipList() and not folder.GetSubFolderList(), 'Start from an empty Project Manager')
    project = require(manager.CreateProject(title), 'Cannot create local project')
    for key, value in FORMAT.items():
        if project.GetSetting(key) != value:
            require(project.SetSetting(key, value), f'Cannot set {key}')
    pool = project.GetMediaPool()
    media = []
    for file in files:
        clips = pool.ImportMedia([str(file)])
        require(clips and len(clips) == 1, f'Import failed: {file.name}')
        media.append(clips[0])
    timeline = require(pool.CreateEmptyTimeline(title), 'Cannot create timeline')
    origin = timeline.GetStartFrame()

    def insert(index, track, start, first, end):
        info = {'mediaPoolItem': media[index], 'mediaType': 2 if index == 1 else 1,
                'trackIndex': track, 'recordFrame': origin + start, 'startFrame': first, 'endFrame': end}
        item = require(pool.AppendToTimeline([info]), f'Insert failed at {start}')[0]
        require(item.GetStart() == origin + start and item.GetDuration() == end - first,
                f'Unexpected timing at {start}: {item.GetStart() - origin}, {item.GetDuration()} frames')
        return item

    cursor = 0
    for first, end in plan['cuts']:
        insert(0, 1, cursor, first, end)
        cursor += end - first
    insert(1, 1, 0, 0, total)
    require(timeline.SetTrackName('video', 1, 'Picture'), 'Cannot name V1')
    require(timeline.SetTrackName('audio', 1, 'Music'), 'Cannot name A1')
    for index, layer in enumerate(plan['layers'], 2):
        require(timeline.AddTrack('video'), 'Cannot add track')
        require(timeline.SetTrackName('video', index, layer['name']), 'Cannot name layer')
        fusion(insert(index, index, layer['start'], 0, layer['frames']))
    require(timeline.GetEndFrame() - origin == total, 'Unexpected timeline length')
    require(manager.SaveProject(), 'Cannot save project')
    print(title, total, 'frames')


def preview(manager, root, title, total, name, start, frames):
    project = manager.GetCurrentProject()
    require(project and project.GetName() == title, 'Open the matching project')
    timeline = project.GetCurrentTimeline()
    require(timeline and timeline.GetName() == title, 'Select the matching timeline')
    require(0 <= start < start + frames <= total == timeline.GetEndFrame() - timeline.GetStartFrame(),
            'Invalid preview range or changed timeline')
    directory = (root / 'previews').resolve(strict=True)
    require(directory.parent == root and name and Path(name).name == name, 'Invalid preview path')
    output = directory / (name + '.mp4')
    require(not os.path.lexists(output), 'Preview already exists')
    require(not project.IsRenderingInProgress(), 'Render already running')
    require(project.SetCurrentRenderMode(1), 'Cannot select single clip mode')
    require(project.SetCurrentRenderFormatAndCodec('mp4', 'H264'), 'H.264 unavailable')
    first = timeline.GetStartFrame() + start
    settings = {'MarkIn': first, 'MarkOut': first + frames - 1,
                'TargetDir': str(directory), 'CustomName': name, 'ExportAudio': True, 'ExportVideo': True,
                'FormatWidth': 1080, 'FormatHeight': 1920, 'FrameRate': 24.0}
    require(project.SetRenderSettings(settings), 'Cannot configure preview')
    job = require(project.AddRenderJob(), 'Cannot queue preview')
    require(project.StartRendering([job], False), 'Cannot start preview')
    while project.IsRenderingInProgress():
        time.sleep(0.5)
    status = project.GetRenderJobStatus(job)['JobStatus']
    require(status == 'Complete', f'Render status: {status}')
    require(probe(output, 'v') == frames, 'Unexpected preview length')
    probe(output, 'a')
    print(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='action', required=True)
    commands.add_parser('status')
    commands.add_parser('create').add_argument('plan', type=Path)
    render = commands.add_parser('preview')
    render.add_argument('plan', type=Path)
    render.add_argument('name')
    render.add_argument('start', type=int)
    render.add_argument('frames', type=int)
    args = parser.parse_args()
    app, manager = connect()
    if args.action == 'status':
        print(app.GetProductName(), app.GetVersionString(), 'local Disk')
        return
    root, title, plan, files, total = read_plan(args.plan)
    if args.action == 'create':
        create(manager, title, plan, files, total)
    else:
        preview(manager, root, title, total, args.name, args.start, args.frames)


if __name__ == '__main__':
    try:
        main()
    except (ImportError, OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
