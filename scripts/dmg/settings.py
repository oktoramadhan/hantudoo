# dmgbuild settings for the Hantudoo disk image.
#
# dmgbuild writes the Finder window layout itself, so no Finder automation (and
# no permission prompt) is needed. Used by scripts/release.mjs:
#
#   dmgbuild -s scripts/dmg/settings.py -D app=path/to/Hantudoo.app -D root=. "Hantudoo" out.dmg

import os

# dmgbuild runs this file without __file__, so the project root comes in as a define
# (the release script passes it) or is the folder it's run from.
root = os.path.abspath(defines.get("root", os.getcwd()))  # noqa: F821  (provided by dmgbuild)
app = defines.get("app")  # noqa: F821
app_name = os.path.basename(app)

# Volume
format = "ULFO"  # LZFSE-compressed, smaller than the classic UDZO
filesystem = "HFS+"
size = None
icon = os.path.join(root, "src-tauri", "icons", "icon.icns")

# Contents: the app, and a link to /Applications to drag it onto
files = [app]
symlinks = {"Applications": "/Applications"}

# Window: matches scripts/dmg/make_background.py (660 × 440, icons at y = 196)
background = os.path.join(root, "src-tauri", "dmg", "background.tiff")
window_rect = ((200, 140), (660, 440))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
sidebar_width = 0

icon_size = 112
text_size = 13
icon_locations = {
    app_name: (180, 196),
    "Applications": (480, 196),
}
arrange_by = None
grid_offset = (0, 0)
grid_spacing = 100
scroll_position = (0, 0)
label_pos = "bottom"
show_icon_preview = False
include_icon_view_settings = True
include_list_view_settings = False
