"""Contrôles du générateur livré au navigateur dans boxes.zip."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "boxes.zip"))
from boxes.generators.photophore import Photophore


def preparer(*options):
    boite = Photophore()
    boite.parseArgs(["--reference=0", "--tabs=0", "--inner_corners=loop", *options])
    boite.open()
    return boite


def groupes(boite):
    boite.render()
    return ET.fromstring(boite.close().getvalue()).findall("{*}g")


class TestAssemblage(unittest.TestCase):
    def test_compensation_laser(self):
        for mode in ("photophore", "complet", "test"):
            for burn in (0, 0.075, 0.085, 0.2):
                pieces = groupes(preparer("--plan=" + mode, f"--burn={burn}"))
                for piece in pieces:
                    for path in piece:
                        self.assertAlmostEqual(float(path.get("stroke-width")), max(0.05, 2 * burn))
            for burn in (-0.001, 0.201, 0.75, 0.85):
                with self.assertRaisesRegex(ValueError, "compensation laser"):
                    groupes(preparer("--plan=" + mode, f"--burn={burn}"))

    def test_deux_doigts_et_deux_ouvertures(self):
        for style in ("rectangular", "springs"):
            for epaisseur in (2.8, 3, 5):
                with self.subTest(style=style, epaisseur=epaisseur):
                    boite = preparer("--plan=test", "--FingerJoint_style=" + style,
                                     f"--thickness={epaisseur}", "--FingerJoint_finger=1.7",
                                     "--FingerJoint_space=1.25", "--FingerJoint_play=0.04",
                                     "--decalage_ouvertures=0.18")
                    bord, complement = boite.edges["f"], boite.edges["F"]
                    with patch.object(bord, "draw_finger", wraps=bord.draw_finger) as doigts, \
                         patch.object(complement, "draw_finger", wraps=complement.draw_finger) as encoches, \
                         patch.object(boite, "rectangularHole", wraps=boite.rectangularHole) as trous:
                        pieces = groupes(boite)
                    self.assertEqual([len(g) for g in pieces], [3, 1])
                    self.assertTrue(all(p.get("stroke") == "rgb(255,0,0)" for g in pieces for p in g))
                    self.assertEqual(doigts.call_count, 2)
                    self.assertEqual(encoches.call_count, 2)
                    for doigt, encoche in zip(doigts.call_args_list, encoches.call_args_list):
                        self.assertEqual(doigt.args[2], style)
                        self.assertTrue(doigt.args[3])
                        self.assertFalse(encoche.args[3])
                        self.assertAlmostEqual(encoche.args[0] - doigt.args[0], 0.04 * epaisseur)
                        self.assertAlmostEqual(encoche.args[1], doigt.args[1])
                    self.assertEqual(trous.call_count, 2)
                    a, b = trous.call_args_list
                    self.assertAlmostEqual(b.args[0] - a.args[0], (1.7 + 1.25) * epaisseur)

    def test_le_surplus_ne_modifie_que_les_ouvertures(self):
        def tracer(surplus):
            boite = preparer("--plan=test", "--burn=0.12", f"--decalage_ouvertures={surplus}")
            boite.render()
            trous = [p.extents() for p in boite.surface.parts[0].pathes[:2]]
            svg = ET.fromstring(boite.close().getvalue())
            return trous, [p.get("d") for p in svg.findall(".//{*}path")][2:]

        avant, contours = tracer(0)
        apres, autres = tracer(0.15)
        self.assertEqual(contours, autres)
        for a, b in zip(avant, apres):
            self.assertAlmostEqual(b.width - a.width, 0.30)
            self.assertAlmostEqual(b.height - a.height, 0.30)
            self.assertAlmostEqual(b.xmin + b.xmax, a.xmin + a.xmax)
            self.assertAlmostEqual(b.ymin + b.ymax, a.ymin + a.ymax)

    def test_plan_complet(self):
        for fond in ("--bottom_edge=h", "--bottom_edge=s"):
            seul = groupes(preparer(fond))
            complet = groupes(preparer(fond, "--plan=complet"))
            self.assertEqual(len(seul), 5)
            self.assertEqual(len(complet), 7)
            self.assertEqual([p.attrib for g in seul for p in g],
                             [p.attrib for g in complet[:5] for p in g])
            self.assertEqual(sum(p.get("stroke") == "rgb(255,0,0)" for g in complet for p in g), 4)

    def test_limite_surplus(self):
        for mode in ("photophore", "complet", "test"):
            for value in (0, 0.16, 0.17, 0.2):
                self.assertTrue(groupes(preparer("--plan=" + mode, f"--decalage_ouvertures={value}")))
            for value in (-0.01, 0.201, 0.21, 3):
                with self.assertRaisesRegex(ValueError, "surplus"):
                    groupes(preparer("--plan=" + mode, f"--decalage_ouvertures={value}"))

    def test_ouvertures_jointives(self):
        with self.assertRaisesRegex(ValueError, "se touchent"):
            groupes(preparer("--plan=test", "--decalage_ouvertures=0.2", "--thickness=0.2"))


if __name__ == "__main__":
    unittest.main()
