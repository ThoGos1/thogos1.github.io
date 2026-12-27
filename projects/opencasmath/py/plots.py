"""Keeps the plots that the page shows, so that they can be drawn again with other axes, and takes
plots in space apart, so that the page can turn them without asking Python."""
import base64, io, math, re
import numpy as np

_kept = {}  # (doc, block) -> its figures

def keep(doc, block, figures):
    _kept[doc, block] = figures

def forget(doc):
    for key in [k for k in _kept if k[0] == doc]:
        del _kept[key]


def _tidy(value, span):
    """Enough digits for this span, and no more"""
    return round(float(value), max(0, 5 - math.floor(math.log10(span)))) if span > 0 and math.isfinite(span) and math.isfinite(value) else float(value)

def _axes(figure):
    """The axes that can be changed, with their number"""
    return [(k, ax) for k, ax in enumerate(figure.axes) if ax.name in ('rectilinear', '3d') and ax.get_label() != '<colorbar>' and not hasattr(ax, '_colorbar')]

def _names(ax):
    return 'xyz' if ax.name == '3d' else 'xy'

def _get(ax, what):
    return getattr(ax, f'get_{what}')()

def _style(ax):
    if ax.name == '3d':  # these have a flag of their own
        return 'none' if not getattr(ax, '_axis3don', True) else 'boxed' if getattr(ax, 'boxed', False) else 'normal'
    if not ax.axison:
        return 'none'
    seen = lambda s: s.get_visible() and s.get_edgecolor()[3] > 0
    return 'boxed' if seen(ax.spines['top']) and seen(ax.spines['right']) else 'normal'

def _home(ax):
    """How the axes were when the plot was made"""
    home = {'title': ax.get_title()}
    for a in _names(ax):
        home[a] = _get(ax, f'{a}lim')
        home[a + 'label'] = _get(ax, f'{a}label')
        home[a + 'log'] = _get(ax, f'{a}scale') == 'log'
    if ax.name == '3d':
        home.update(azim=ax.azim, elev=ax.elev, grid=bool(getattr(ax, '_draw_grid', True)), style=_style(ax), aspect=np.array(ax._box_aspect, dtype=float))
    else:
        lines = ax.xaxis.get_gridlines()
        home.update(grid=bool(lines and lines[0].get_visible()), aspect=ax.get_aspect(), spines={k: (s.get_visible(), s.get_position(), s.get_edgecolor()) for k, s in ax.spines.items()})
        home['style'] = _style(ax)
    home['equal'] = home['aspect'] == 1 if ax.name != '3d' else False
    return home

def _limits(value, log=False):
    if not value or len(value) != 2:
        return None
    a, b = sorted(map(float, value))
    if log and a <= 0:
        a = b / 1000
    return (a, b) if math.isfinite(a) and math.isfinite(b) and b > a else None

def apply(ax, look):
    """Give the axes this look; what it doesn't mention goes back to how it was"""
    home, get = ax.home, lambda k: look[k] if look.get(k) is not None else ax.home[k]
    names = _names(ax)
    if ax.name != '3d':
        for a in names:
            if (_get(ax, f'{a}scale') == 'log') != get(a + 'log'):
                getattr(ax, f'set_{a}scale')('log' if get(a + 'log') else 'linear')
    new = {a: _limits(look.get(a), ax.name != '3d' and get(a + 'log')) for a in names}
    fits = [draw(new['x'], new['y']) for draw in getattr(ax, 'redraws', [])] if ax.touched or new['x'] or new['y'] else []
    ax.touched = bool(new['x'] or new['y'])
    fits = [f for f in fits if f]
    last = names[-1]
    if (new['x'] or len(names) == 3 and new['y']) and not new[last] and (fits or len(names) == 2 and not getattr(ax, 'redraws', None)):  # only the width was given: find the height that goes with it
        if fits:
            new[last] = min(f[0] for f in fits), max(f[1] for f in fits)
        else:
            ax.set_xlim(new['x'])
            heights = [np.ravel(line.get_ydata())[(x >= new['x'][0]) & (x <= new['x'][1])] for line in ax.lines if line.get_transform() == ax.transData and (x := np.asarray(line.get_xdata(), dtype=float)).size > 2]
            heights = np.concatenate(heights) if heights else np.array([])
            heights = heights[np.isfinite(heights)]
            if heights.size and np.ptp(heights) > 0:
                new[last] = heights.min() - .05 * np.ptp(heights), heights.max() + .05 * np.ptp(heights)
    for a in names:
        limits = new[a] or home[a]
        if ax.name != '3d' and get(a + 'log'):
            limits = _limits(limits, True) or (1e-3, 1)
        getattr(ax, f'set_{a}lim')(limits)
        getattr(ax, f'set_{a}label')(get(a + 'label'))
    ax.set_title(get('title'))
    style = get('style')
    if ax.name == '3d':
        ax.view_init(elev=float(get('elev')), azim=float(get('azim')))
        ax.grid(get('grid'))
        spans = [b - a for a, b in (ax.get_xlim(), ax.get_ylim(), ax.get_zlim())]
        ax.set_box_aspect([max(s, max(spans) / 12) for s in spans] if look.get('equal') else home['aspect'])
        ax.set_axis_on() if style != 'none' else ax.set_axis_off()
        ax.boxed = style == 'boxed'
        return
    if look.get('grid') is not None:
        ax.grid(bool(look['grid']), alpha=.4)
    elif not home['grid']:
        ax.grid(False)
    ax.set_aspect('equal' if get('equal') else 'auto' if home['equal'] else home['aspect'], adjustable='box')
    ax.set_axis_on() if style != 'none' else ax.set_axis_off()
    for k, spine in ax.spines.items():
        visible, place, color = home['spines'][k]
        if style != home['style']:
            visible, place, color = style == 'boxed' or k in ('left', 'bottom'), ('outward', 0) if style == 'boxed' else place, 'black'
        if place in ('zero', ('data', 0), ('data', 0.0), 'center'):  # through the origin, or at the edge when that is out of sight
            low, high = ax.get_xlim() if k in ('left', 'right') else ax.get_ylim()
            place = 'zero' if low <= 0 <= high else ('axes', 0 if low > 0 else 1)
        if place is not None and spine.get_position() != place:
            spine.set_position(place)
        spine.set_visible(visible), spine.set_color(color)


def resize(figure, size):
    """Lay the plot out again for this width and height on the page; the letters keep their size"""
    from matplotlib.transforms import Bbox
    if not hasattr(figure, 'first'):
        figure.first, figure.sized = tuple(figure.get_size_inches()), None
    try:
        size = tuple(min(max(float(v), 80), 3000) for v in size)[:2] if size and len(size) == 2 else None
    except (TypeError, ValueError):
        size = None
    if size == figure.sized:
        return
    figure.set_size_inches(figure.first)
    figure.sized, figure.frame_box = size, None
    if not size:
        return
    tight = lambda: (figure.draw_without_rendering(), figure.get_tightbbox(figure.canvas.get_renderer()).padded(.1))[1]
    per_inch = min(560 / tight().width, 140)  # as large as the letters were
    want = np.array(size) / per_inch
    inches = want.copy()
    for _ in range(4):  # the edges around the axes don't grow with the picture
        figure.set_size_inches(inches)
        box = tight()
        inches = np.clip(inches + want - [box.width, box.height], .4 * want, 1.4 * want)
    figure.set_size_inches(inches)
    box = tight()
    x, y = (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2
    figure.frame_box = Bbox.from_extents(x - want[0] / 2, y - want[1] / 2, x + want[0] / 2, y + want[1] / 2)

def picture(figure, dpi=140):
    """The plot as a PNG without empty edges, and where the axes are in it"""
    renderer = figure.canvas.get_renderer()
    figure.draw_without_rendering()
    from matplotlib.transforms import Bbox
    box = figure.get_tightbbox(renderer).padded(.1)
    if getattr(figure, 'frame_box', None) is not None:  # don't jump about while somebody drags it
        box = Bbox.union([box, figure.frame_box])
    figure.frame_box = box
    buf = io.BytesIO()
    figure.savefig(buf, format='png', dpi=dpi, bbox_inches=box)
    places = {}
    for k, ax in _axes(figure):
        b = ax.get_window_extent(renderer).transformed(figure.dpi_scale_trans.inverted())
        places[k] = [round(v, 5) for v in ((b.x0 - box.x0) / box.width, (box.y1 - b.y1) / box.height, b.width / box.width, b.height / box.height)]
    return base64.b64encode(buf.getvalue()).decode(), places


def _hex(rgba):
    return '#' + ''.join(f'{round(255 * min(max(float(c), 0), 1)):02x}' for c in rgba)

def _each(colors, count):
    colors = [_hex(c) for c in np.atleast_2d(np.asarray(colors, dtype=float))] if len(colors) else []
    return [colors[i % len(colors)] for i in range(count)] if len(set(colors)) > 1 else colors[0] if colors else None

def scene(ax):
    """Everything in a plot in space as numbers and colours; None when it has something else in it"""
    from mpl_toolkits.mplot3d import art3d
    limits = [_get(ax, f'{a}lim') for a in 'xyz']
    digits = [max(0, 4 - math.floor(math.log10(max(abs(b - a), 1e-300)))) for a, b in limits]
    flat = lambda p: np.stack([np.round(np.asarray(p, dtype=float)[:, k], digits[k]) for k in range(3)], axis=1).ravel().tolist()
    points = lambda p: [v if math.isfinite(v) else None for v in flat(p)]
    parts = []
    for artist in [*ax.collections, *ax.lines, *ax.patches, *ax.images]:
        if not artist.get_visible():
            continue
        if isinstance(artist, art3d.Poly3DCollection):
            faces = getattr(artist, '_faces', None)
            if faces is not None:
                faces, bad = np.ma.getdata(faces), getattr(artist, '_invalid_vertices', None)
                faces = [f if bad is None or bad is False or not np.ndim(bad) else f[~b] for f, b in zip(faces, bad if np.ndim(bad) else [None] * len(faces))]
            else:
                faces = [np.asarray(artist._vec)[:3, s].T for s in artist._segslices]
            colors, edges = _each(artist._facecolor3d, len(faces)), _each(artist._edgecolor3d, len(faces))
            good = [i for i, f in enumerate(faces) if len(f) > 2 and np.isfinite(f).all()]
            pick = lambda c: [c[i] for i in good] if isinstance(c, list) else c
            width = np.ravel(artist.get_linewidth())
            parts.append({'k': 'face', 'p': [flat(faces[i]) for i in good], 'c': pick(colors), 'e': pick(edges), 'w': float(width[0]) if width.size else 0})
        elif isinstance(artist, art3d.Line3DCollection):
            segments = [np.asarray(s, dtype=float) for s in artist._segments3d]
            colors, width = _each(artist.get_colors(), len(segments)), np.ravel(artist.get_linewidth())
            good = [i for i, s in enumerate(segments) if len(s) > 1 and np.isfinite(s).all()]
            parts.append({'k': 'lines', 'p': [flat(segments[i]) for i in good], 'c': [colors[i] for i in good] if isinstance(colors, list) else colors, 'w': float(width[0]) if width.size else 1})
        elif isinstance(artist, art3d.Path3DCollection):
            p = np.stack([np.ma.filled(np.ma.asarray(c, dtype=float), np.nan).ravel() for c in artist._offsets3d], axis=1)
            colors = _each(artist._facecolors, len(p)) or _each(artist._edgecolors, len(p))
            if colors is None or isinstance(colors, str) and colors.endswith('00') and len(colors) == 9:
                continue
            parts.append({'k': 'dots', 'p': points(p), 'c': colors, 's': [round(math.sqrt(s), 2) for s in np.ravel(artist._sizes3d)][:len(p)]})
        elif isinstance(artist, art3d.Line3D):
            from matplotlib.colors import to_rgba
            p = np.stack([np.broadcast_to(np.asarray(c, dtype=float), np.shape(artist._verts3d[0])).ravel() for c in artist._verts3d], axis=1)
            color = _hex(to_rgba(artist.get_color(), artist.get_alpha()))
            if artist.get_linestyle() not in ('None', 'none', ' ', ''):
                parts.append({'k': 'line', 'p': points(p), 'c': color, 'w': artist.get_linewidth(), 'd': artist.get_linestyle() != '-'})
            if artist.get_marker() not in ('None', 'none', None, ' ', ''):
                parts.append({'k': 'dots', 'p': points(p), 'c': color, 's': [artist.get_markersize()]})
        else:
            return None
    texts = []
    for t in ax.texts:
        if not isinstance(t, art3d.Text3D):
            return None
        texts.append({'p': [float(v) for v in t.get_position_3d()], 't': t.get_text(), 'c': _hex(__import__('matplotlib').colors.to_rgba(t.get_color()))})
    legend, aspect = ax.get_legend(), np.asarray(ax._box_aspect, dtype=float)
    return {'parts': parts, 'texts': texts, 'aspect': (aspect / aspect.max()).round(4).tolist(),
            'legend': [[t.get_text(), _hex(__import__('matplotlib').colors.to_rgba(h.get_color() if hasattr(h, 'get_color') else h.get_facecolor()))] for t, h in zip(legend.get_texts(), legend.legend_handles)] if legend else []}


def _readable(label):
    """$f{\\left(x \\right)}$ as f(x)"""
    plain = re.sub(r'\\left|\\right|\\operatorname|[{}$ ]', '', label) if label.startswith('$') and label.endswith('$') else label
    return label if '\\' in plain else plain

def _facts(ax, place):
    fact = {'box': place, 'space': ax.name == '3d', 'title': ax.get_title(), 'live': bool(getattr(ax, 'redraws', None))}
    for a in _names(ax):
        low, high = _get(ax, f'{a}lim')
        fact[a] = [_tidy(low, abs(high - low)), _tidy(high, abs(high - low))]
        fact[a + 'label'] = _readable(_get(ax, f'{a}label'))
        fact[a + 'log'] = _get(ax, f'{a}scale') == 'log'
    fact['infinite'] = bool(getattr(ax, 'squeezed', False)) and not ax.touched
    if ax.name == '3d':
        fact.update(azim=ax.azim, elev=ax.elev, grid=bool(getattr(ax, '_draw_grid', True)), style=_style(ax), equal=bool(ax.look.get('equal')))
    else:
        lines = ax.xaxis.get_gridlines()
        fact.update(grid=bool(lines and lines[0].get_visible()), equal=ax.get_aspect() == 1,
                    style=_style(ax))
    return fact

def item(figure, block, n, look=None):
    """What the page needs to show a plot. look: number of the axes -> what is different from the usual"""
    axes = _axes(figure)
    for k, ax in axes:
        if not hasattr(ax, 'home'):
            ax.home, ax.touched, ax.look = _home(ax), False, {}
        wanted = (look or {}).get(str(k)) or {}
        if wanted != ax.look:
            try:
                apply(ax, wanted)
                ax.look = wanted
            except Exception:  # nothing to see there, or limits that don't work: stay as it was
                apply(ax, ax.look)
    if not look:
        figure.frame_box = None
    resize(figure, (look or {}).get('size'))
    data, places = picture(figure)
    out = {'type': 'image', 'data': data, 'plot': {'block': block, 'n': n, 'axes': {str(k): _facts(ax, places[k]) for k, ax in axes}}}
    if len(figure.axes) == 1 and axes and axes[0][1].name == '3d':
        try:
            out['scene'] = scene(axes[0][1])
        except Exception:
            pass  # then Python turns it
        if not out.get('scene'):
            out.pop('scene', None)
    return out

def movie(figure, block, n):
    pictures, scenes, facts = [], [], None
    for i in range(min(figure.frames, 200)):
        figure.frame(i)
        ax = figure.axes[0] if len(figure.axes) == 1 and figure.axes[0].name == '3d' else None
        if ax is None or not pictures or not scenes:
            buf = io.BytesIO()
            figure.savefig(buf, format='png', dpi=100)
            pictures.append(base64.b64encode(buf.getvalue()).decode())
        else:
            figure.draw_without_rendering()
        if ax is not None and len(scenes) == i:
            try:
                s = scene(ax)
            except Exception:
                s = None
            if s:
                ax.touched, ax.look = False, {}
                s['title'] = ax.get_title()
                facts = facts or _facts(ax, None)
                scenes.append(s)
    if scenes and len(scenes) == min(figure.frames, 200):
        return {'type': 'movie', 'frames': pictures[:1], 'scenes': scenes, 'plot': {'block': block, 'n': n, 'axes': {'0': facts}}}
    return {'type': 'movie', 'frames': pictures}

def again(doc, block, n, look):
    figures = _kept.get((doc, block))
    return item(figures[n], block, n, look) if figures and n < len(figures) and figures[n] is not None else None


# ---------------------------------------------------------------- plots of SymPy itself
def _follow(ax, series, lines, collections):
    """Let SymPy compute its own plots for other limits as well"""
    from sympy.plotting.series import LineOver1DRangeSeries, SurfaceOver2DRangeSeries
    if series and all(isinstance(s, SurfaceOver2DRangeSeries) for s in series) and len(collections) == len(series):
        now, first = list(collections), [(s.ranges[0], s.ranges[1]) for s in series]
        def again(x, y):
            heights = []
            for i, (s, (u, v)) in enumerate(zip(series, first)):
                new = SurfaceOver2DRangeSeries(s.expr, (u[0], *(x or u[1:])), (v[0], *(y or v[1:])), n1=40, n2=40)
                X, Y, Z = new.get_data()
                now[i].remove()
                now[i] = ax.plot_surface(X, Y, Z, cmap='viridis', rstride=1, cstride=1, linewidth=.1)
                heights.append(np.asarray(Z, dtype=float).ravel())
            Z = np.concatenate(heights)
            Z = Z[np.isfinite(Z)]
            return (Z.min(), Z.max()) if Z.size and np.ptp(Z) > 0 else None
        ax.redraws = [again]
        return
    pairs = [(line, s) for line, s in zip(lines, [s for s in series if s.is_2Dline]) if type(s) is LineOver1DRangeSeries]
    if not pairs or len(lines) != len([s for s in series if s.is_2Dline]):
        return
    old, apart = [line.get_data() for line, _ in pairs], len({str(s.ranges[0][1:]) for _, s in pairs}) > 1
    def again(x, _):
        heights = []
        for (line, s), data in zip(pairs, old):
            if x:
                t, a, b = s.ranges[0]
                low, high = (max(x[0], float(a)), min(x[1], float(b))) if apart else x  # curves with ranges of their own keep to them
                if low >= high:
                    line.set_data([], [])
                    continue
                data = LineOver1DRangeSeries(s.expr, (t, low, high), adaptive=False, n=1500).get_data()
            line.set_data(*data)
            heights.append(np.asarray(data[1], dtype=float))
        Y = np.concatenate(heights) if heights else np.array([])
        Y = Y[np.isfinite(Y)]
        if not Y.size or np.ptp(Y) == 0:
            return None
        low, high = np.percentile(Y, [3, 97])
        return (low - (high - low), high + (high - low)) if np.ptp(Y) > 25 * (high - low) > 0 else (Y.min() - .05 * np.ptp(Y), Y.max() + .05 * np.ptp(Y))
    ax.redraws = [again]

def follow_sympy():
    from sympy.plotting.backends.matplotlibbackend import MatplotlibBackend
    draw = MatplotlibBackend._process_series
    def process(self, series, ax):
        series = list(series)
        lines, collections = len(ax.lines), len(ax.collections)
        draw(self, series, ax)
        try:
            _follow(ax, series, ax.lines[lines:], ax.collections[collections:])
        except Exception:  # then only the axes change
            pass
    if not getattr(draw, 'followed', False):
        process.followed = True
        MatplotlibBackend._process_series = process
