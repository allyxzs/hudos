"""Draw visual previews for the README; these are not captures from a running host."""
from __future__ import annotations

from math import cos, pi, sin
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "previews"
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1440, 900
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")
PALETTE = {
    "black": "#050607", "panel": "#090b0d", "line": "#1b2024", "line2": "#13181b",
    "text": "#e8edf0", "sub": "#859098", "dim": "#515b61", "violet": "#b99bff",
    "blue": "#61d5ff", "amber": "#f1a178", "acid": "#c1ef7c", "inside": "#0c0f12",
}


def f(size, style="regular"):
    name = {"regular": "DejaVuSans.ttf", "bold": "DejaVuSans-Bold.ttf", "mono": "DejaVuSansMono.ttf"}[style]
    try:
        return ImageFont.truetype(str(FONT_DIR / name), size)
    except OSError:
        return ImageFont.load_default(size=size)


def tx(draw, xy, text, size=10, color=None, style="regular", anchor=None):
    draw.text(xy, text, font=f(size, style), fill=color or PALETTE["text"], anchor=anchor)


def line(draw, xy, color=None, width=1):
    draw.line(xy, fill=color or PALETTE["line"], width=width)


def rr(draw, box, radius, fill, outline=None):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline)


def field_points(draw, rect, phase=0, energy=.14, count=2700):
    x0, y0, x1, y1 = rect
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    scale = min(x1 - x0, y1 - y0) * .48
    rand = Random(314159)
    colors = [PALETTE["violet"], PALETTE["blue"], PALETTE["amber"]]
    for i in range(count):
        lane = i % 3
        seed_a = rand.random()
        seed_r = rand.random()
        seed_s = rand.random()
        angle = seed_a * 2 * pi + phase * (.22 if lane != 1 else -.29) + sin(phase + seed_s * 7) * .12
        radius = (.12 + seed_r * (.34 + energy * .25) + sin(phase * 1.6 + seed_a * 8) * .02) * scale
        twist = angle + sin(radius / scale * 8 - phase) * .23
        px = cx + cos(twist) * radius * 1.13
        py = cy + sin(twist) * radius * .78
        r = 1 if seed_s < .86 else 2
        color = colors[lane]
        if seed_r > .93 and r == 2:
            color = "#f3e9cf"
        alpha = .5 + seed_s * .4
        # mix each point toward neutral gray to keep the field granular rather than neon haze
        if alpha < .68:
            color = "#7b7d90" if lane == 0 else "#6d8790" if lane == 1 else "#927b71"
        draw.ellipse((px-r, py-r, px+r, py+r), fill=color)


def draw_preview(phase=0, energy=.14, active=""):
    im = Image.new("RGB", (W, H), PALETTE["black"])
    d = ImageDraw.Draw(im)
    # Frame and narrow top rail
    line(d, (22, 57, W-22, 57))
    tx(d, (35, 28), "H", 16, PALETTE["text"], "bold", "mm")
    d.ellipse((49, 25, 55, 31), fill=PALETTE["amber"])
    tx(d, (65, 28), "HUD·OS", 13, PALETTE["text"], "bold", "lm")
    line(d, (132, 20, 132, 36), "#2c3338")
    tx(d, (145, 28), "FLOW TERMINAL / 01", 8, PALETTE["sub"], "mono", "lm")
    d.ellipse((621, 25, 627, 31), fill=PALETTE["acid"])
    tx(d, (636, 28), "LOCAL KERNEL", 8, PALETTE["sub"], "mono", "lm")
    tx(d, (731, 28), "/", 8, PALETTE["dim"], "mono", "lm")
    tx(d, (746, 28), "STREAM OPEN", 8, PALETTE["sub"], "mono", "lm")
    tx(d, (1295, 28), "09:41:28", 8, PALETTE["sub"], "mono", "lm")
    tx(d, (1360, 28), "NODE LOCAL", 8, PALETTE["sub"], "mono", "lm")
    # Layout measurements mirror desktop CSS
    left = (22, 68, 292, 820)
    center = (303, 68, 1181, 820)
    right = (1192, 68, 1418, 820)
    rr(d, left, 0, PALETTE["panel"], PALETTE["line"])
    rr(d, center, 0, PALETTE["black"], "#171b20")
    rr(d, right, 0, PALETTE["panel"], PALETTE["line"])
    # Terminal pane
    tx(d, (37, 86), "01 / INPUT", 8, "#67737a", "mono")
    tx(d, (37, 107), "Command line", 16, PALETTE["text"], "regular")
    tx(d, (145, 107), ".", 16, PALETTE["amber"], "bold")
    rr(d, (250, 82, 276, 99), 0, PALETTE["panel"], "#252b30")
    tx(d, (263, 91), "⌘ K", 7, "#667078", "mono", "mm")
    tx(d, (37, 134), "A small, restricted console.", 8, "#647078", "mono")
    tx(d, (37, 147), "No arbitrary shell commands.", 8, "#647078", "mono")
    line(d, (36, 167, 278, 167), PALETTE["line2"])
    entries = [
        ("09:41:02", "↳", "HUD-OS / local session ready", PALETTE["dim"]),
        ("09:41:02", "↳", "type help to see available commands", PALETTE["dim"]),
        ("09:41:28", "›", "sysinfo", PALETTE["text"]),
        ("09:41:28", "↳", "HOST       atelier-node", "#b7c1c3"),
        ("", "", "PLATFORM   linux / x64", "#b7c1c3"),
        ("", "", "CORES      12", "#b7c1c3"),
        ("", "", "CPU LOAD   14.6% · load 1.75", "#b7c1c3"),
        ("", "", "MEMORY     9.82 / 31.24 GB", "#b7c1c3"),
        ("", "", "UPTIME     7h 18m", "#b7c1c3"),
        ("09:41:34", "›", "agent atlas summarize this trace", PALETTE["text"]),
        ("09:41:34", "↳", "ATLAS accepted the task.", "#b7c1c3"),
        ("", "", "Visual telemetry only; no model was called.", "#728087"),
        ("09:41:36", "↳", "ATLAS completed", PALETTE["violet"]),
        ("09:41:39", "›", "pulse 0.8", PALETTE["text"]),
        ("09:41:39", "↳", "Pulse injected at 80% intensity.", PALETTE["blue"]),
    ]
    y = 187
    for t, sym, text, color in entries:
        if t: tx(d, (37, y), t, 7, "#515b62", "mono")
        if sym: tx(d, (91, y), sym, 8, PALETTE["acid"] if sym == "›" else color, "mono")
        tx(d, (104, y), text, 7, color, "mono")
        y += 19
    line(d, (36, 716, 278, 716), "#252b30")
    tx(d, (37, 737), "hud", 8, "#aab1b5", "mono", "lm")
    tx(d, (56, 737), "@", 8, PALETTE["violet"], "mono", "lm")
    tx(d, (65, 737), "local  ›", 8, "#aab1b5", "mono", "lm")
    tx(d, (122, 737), "try: sysinfo", 8, "#465058", "mono", "lm")
    rr(d, (248, 725, 275, 750), 0, "#0d1215", "#252e32")
    tx(d, (261, 738), "→", 12, PALETTE["acid"], "mono", "mm")
    tx(d, (37, 771), "QUICK RUN", 7, "#536068", "mono", "lm")
    for i, t in enumerate(("sysinfo", "agents", "pulse")):
        x = 102 + i*55
        rr(d, (x, 760, x+51, 780), 0, PALETTE["panel"], "#20272b")
        tx(d, (x+25, 770), t, 7, "#99a4a7", "mono", "mm")
    line(d, (36, 792, 278, 792))
    tx(d, (37, 807), "●  RESTRICTED MODE", 7, PALETTE["acid"], "mono", "lm")
    tx(d, (278, 807), "03 COMMANDS", 7, "#788389", "mono", "rm")
    # Particle field frame
    tx(d, (323, 86), "02 / FLOW FIELD", 8, "#67737a", "mono")
    tx(d, (323, 109), "Signal, made visible", 16, PALETTE["text"])
    tx(d, (456, 109), ".", 16, PALETTE["amber"], "bold")
    tx(d, (744, 86), "FIELD / XY·08", 7, "#536067", "mono")
    tx(d, (832, 86), "GPU / SHADER ACTIVE", 7, "#536067", "mono")
    rr(d, (1087, 81, 1166, 105), 0, PALETTE["panel"], "#22292d")
    tx(d, (1126, 93), "Ⅱ  PAUSE FIELD", 7, "#8c979d", "mono", "mm")
    # Thin measurement grid
    for xx in range(center[0]+24, center[2]-12, 62): line(d, (xx, 125, xx, 775), "#0b0e10")
    for yy in range(125, 776, 62): line(d, (center[0]+12, yy, center[2]-12, yy), "#0b0e10")
    # Field area, avoid overlays
    field_points(d, (center[0]+16, center[1]+53, center[2]-16, center[3]-53), phase=phase, energy=energy)
    # Small alignment marks
    for xx, yy, sx, sy in [(316,121,1,1),(1167,121,-1,1),(316,775,1,-1),(1167,775,-1,-1)]:
        line(d, (xx, yy, xx+sx*12, yy), "#657279");line(d,(xx,yy,xx,yy+sy*12),"#657279")
    tx(d, (594, 743), "⌖  MOVE TO DISTURB THE FIELD", 7, "#536068", "mono", "mm")
    line(d, (670, 774, 686, 774), PALETTE["violet"], 2)
    tx(d, (694, 774), "planner/atlas / summarize this trace", 7, "#8d999e", "mono", "lm")
    tx(d, (323, 788), "EVENT DENSITY", 7, "#626e74", "mono", "lm")
    tx(d, (402, 788), "0.67", 10, "#cbd4d6", "mono", "lm")
    tx(d, (431, 788), "/ SEC", 7, "#626e74", "mono", "lm")
    line(d, (473, 782, 473, 794), "#31383c")
    tx(d, (488, 788), "ACTIVE PARTICLES", 7, "#626e74", "mono", "lm")
    tx(d, (591, 788), "17,016", 10, "#cbd4d6", "mono", "lm")
    # Telemetry panel
    tx(d, (1206, 86), "03 / TELEMETRY", 8, "#67737a", "mono")
    tx(d, (1206, 108), "System trace", 16, PALETTE["text"])
    tx(d, (1298, 108), ".", 16, PALETTE["amber"], "bold")
    rr(d, (1360, 82, 1401, 100), 0, PALETTE["panel"], "#202922")
    d.ellipse((1366, 88, 1371, 93), fill=PALETTE["acid"])
    tx(d, (1383, 91), "LIVE", 7, "#87978d", "mono", "mm")
    # CPU + memory
    for y0, title, value, pct, col, detail, extra in [
        (147, "CPU LOAD", "14.6", 14.6, PALETTE["violet"], "1.75 avg / 12 cores", "HOST"),
        (246, "MEMORY", "31.4", 31.4, PALETTE["blue"], "9.82 / 31.24 GB", "RAM"),
    ]:
        tx(d, (1206, y0), title, 8, "#7c888e", "mono", "lm")
        tx(d, (1399, y0-1), value, 18, PALETTE["text"], "regular", "rm")
        tx(d, (1403, y0+1), "%", 8, "#78838a", "mono", "lm")
        rr(d, (1206, y0+23, 1402, y0+26), 0, "#1c2226")
        rr(d, (1206, y0+23, 1206+int(196*pct/100), y0+26), 0, col)
        tx(d, (1206, y0+42), detail, 7, "#5e696f", "mono", "lm")
        tx(d, (1402, y0+42), extra, 7, "#5e696f", "mono", "rm")
        line(d, (1206, y0+61, 1402, y0+61))
    tx(d, (1206, 326), "PROCESS / HUD-OS", 8, "#7c888e", "mono", "lm")
    d.ellipse((1377, 323, 1382, 328), fill=PALETTE["acid"])
    tx(d, (1388, 326), "RUNNING", 7, "#81958a", "mono", "lm")
    tx(d, (1206, 350), "PID", 7, "#5e696f", "mono", "lm");tx(d,(1250,350),"402",8,"#aab4b7","mono","lm")
    tx(d, (1300, 350), "RSS", 7, "#5e696f", "mono", "lm");tx(d,(1337,350),"72.4 MB",8,"#aab4b7","mono","lm")
    tx(d, (1206, 375), "UPTIME", 7, "#5e696f", "mono", "lm");tx(d,(1250,375),"07h 18m",8,"#aab4b7","mono","lm")
    tx(d, (1300, 375), "PLATFORM", 7, "#5e696f", "mono", "lm");tx(d,(1352,375),"LINUX",8,"#aab4b7","mono","lm")
    line(d, (1206, 394, 1402, 394))
    tx(d, (1206, 417), "AGENT BUS", 8, "#67737a", "mono", "lm")
    tx(d, (1402, 417), "01 / 03", 8, "#7a868b", "mono", "rm")
    agents = [("01", "ATLAS", "REASONING", "BUSY", PALETTE["violet"]), ("02", "RELAY", "ROUTING", "IDLE", PALETTE["blue"]), ("03", "MORROW", "MEMORY", "IDLE", PALETTE["amber"])]
    for i, (num, name, role, status, color) in enumerate(agents):
        y0=445+i*46
        line(d, (1206, y0+34, 1402, y0+34), PALETTE["line2"])
        tx(d, (1206, y0+12), num, 7, "#465158", "mono", "lm")
        tx(d, (1231, y0+4), name, 8, PALETTE["text"] if status=="BUSY" else "#bdc5c7", "mono")
        tx(d, (1231, y0+20), role, 7, "#58656b", "mono")
        d.ellipse((1367, y0+9, 1372, y0+14), fill=PALETTE["acid"] if status=="BUSY" else "#627266")
        tx(d, (1378, y0+12), status, 7, "#c2e9a1" if status=="BUSY" else "#647168", "mono", "lm")
    tx(d, (1206, 599), "✳", 10, PALETTE["amber"], "regular", "lm")
    tx(d, (1221, 596), "Demo agents emit visual telemetry only.", 7, "#626d73", "mono", "lm")
    tx(d, (1221, 610), "No model is called from this console.", 7, "#626d73", "mono", "lm")
    # Bottom rail and event tape
    line(d, (22, 831, W-22, 831))
    tx(d, (35, 857), "04 / EVENT STREAM", 8, "#67737a", "mono", "lm")
    events = [("command", "sysinfo", "09:41:28", PALETTE["acid"]), ("agent", "summarize this trace", "09:41:34", PALETTE["violet"]), ("api", "pulse injected", "09:41:39", PALETTE["blue"])]
    ex=180
    for typ, name, clock, col in events:
        rr(d,(ex,844,ex+170,870),0,PALETTE["panel"],PALETTE["line"])
        d.ellipse((ex+8,854,ex+13,859),fill=col)
        tx(d,(ex+21,857),name,7,"#7f8a90","mono","lm")
        tx(d,(ex+163,857),clock,7,"#566168","mono","rm")
        ex+=179
    legend=[("COMMAND",PALETTE["acid"]),("AGENT",PALETTE["violet"]),("API",PALETTE["blue"])]
    lx=1014
    for name,col in legend:
        d.ellipse((lx,852,lx+5,857),fill=col);tx(d,(lx+9,857),name,7,"#6c777d","mono","lm");lx+=72
    line(d,(1233,850,1233,863),"#283034")
    d.polygon([(1262,854),(1267,859),(1262,864),(1257,859)],outline=PALETTE["acid"])
    tx(d,(1274,859),"GPGPU / WEBGL",7,"#a6b591","mono","lm")
    return im


def main():
    preview = draw_preview(phase=0.8, energy=.46)
    preview.save(OUT / "hudos-overview.png", optimize=True)
    preview.crop((22, 68, 292, 820)).save(OUT / "hudos-terminal.png", optimize=True)
    preview.crop((1192, 68, 1418, 820)).save(OUT / "hudos-telemetry.png", optimize=True)
    frames=[]
    for phase, energy in [(0.1,.12),(.55,.58),(1.0,.95),(1.45,.44)]:
        frame=draw_preview(phase,energy).convert("P",palette=Image.Palette.ADAPTIVE,colors=128)
        frames.append(frame)
    frames[0].save(OUT/"hudos-tour.gif",save_all=True,append_images=frames[1:],duration=[1100,850,850,1000],loop=0,optimize=True,disposal=2)
    print(f"HUD-OS previews saved to {OUT}")


if __name__ == "__main__":
    main()
