# SPDX-License-Identifier: MIT
"""Registers the Partailor workbench."""

from pathlib import Path

import FreeCADGui
from PySide.QtCore import QT_TRANSLATE_NOOP

_RESOURCES = Path(__file__).parent / "resources"

FreeCADGui.addLanguagePath(str(_RESOURCES / "translations"))
FreeCADGui.updateLocale()


class PartailorWorkbench(FreeCADGui.Workbench):
    MenuText = "Partailor"
    ToolTip = QT_TRANSLATE_NOOP("Workbench", "Dimensions that use your 3D printer's calibrated clearances")
    Icon = str(_RESOURCES / "icons" / "partailor.svg")

    def Initialize(self):
        from . import commands  # noqa: F401  registers the commands

        names = ["Partailor_Code", "Separator", "Partailor_Fit", "Partailor_Screw", "Partailor_Stock"]
        self.appendToolbar("Partailor", names)
        self.appendMenu("Partailor", names)

    def GetClassName(self):
        return "Gui::PythonWorkbench"


FreeCADGui.addWorkbench(PartailorWorkbench())
