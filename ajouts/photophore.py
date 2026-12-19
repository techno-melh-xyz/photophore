# Photophore à parois pleines, standard ou empilable.
# Basé sur ABox de Boxes.py (Florian Festi, GPL v3 ou ultérieure).

from math import isfinite

from boxes.Color import Color
from boxes.generators.abox import ABox


class Photophore(ABox):
    """Photophore à quatre parois pleines et fond emboîté."""

    description = "Photophore avec ou sans pieds et encoches d’empilage."

    def __init__(self):
        super().__init__()
        self.argparser.add_argument(
            "--decalage_ouvertures", type=float, default=0.1,
            help="Agrandissement des ouvertures du fond en mm par côté",
        )
        self.argparser.add_argument(
            "--plan", choices=("photophore", "complet", "test"), default="photophore",
            help="Photophore seul, photophore avec test ou test seul",
        )
        self._couleur_trous = Color.INNER_CUT

    def rectangularHole(self, x, y, dx, dy, r=0, center_x=True, center_y=True):
        # Sur ce modèle, seules les mortaises du fond (bords h et s) utilisent
        # rectangularHole. Boxes applique ensuite la compensation du laser.
        delta = 2 * self.decalage_ouvertures
        super().rectangularHole(x, y, dx + delta, dy + delta, r, center_x, center_y,
                                color=self._couleur_trous)

    def render(self):
        if not isfinite(self.burn) or not 0 <= self.burn <= 0.2:
            raise ValueError("La compensation laser doit être comprise entre 0 et 0,2 mm.")
        if not isfinite(self.decalage_ouvertures) or not 0 <= self.decalage_ouvertures <= 0.2:
            raise ValueError("Le surplus d’ouverture doit être compris entre 0 et 0,2 mm par côté.")
        if self.plan != "test":
            self._photophore()
        if self.plan != "photophore":
            # Après les deux parois de droite, il reste de la place à côté du fond.
            self._test_assemblage()

    def _test_assemblage(self):
        joint = self.edges["f"].settings
        surplus = joint.play + 2 * self.decalage_ouvertures
        if surplus >= joint.space or surplus >= 2 * joint.edge_width:
            raise ValueError("Les ouvertures du test se touchent ou dépassent du bord. "
                             "Réduisez le surplus ou le jeu, ou augmentez l’espace entre les doigts.")

        # Seuil de deux doigts de calcFingers, plus 1 % du pas pour éviter
        # qu'un arrondi en virgule flottante ne ramène le nombre à un.
        pas = joint.finger + joint.space
        largeur = (joint.surroundingspaces - 1) * joint.space + 2.01 * pas
        prise = max(8.0, 3 * self.thickness)
        self.set_source_color(Color.RED)
        self._couleur_trous = Color.RED
        # Le bord f de la seconde pièce se teste dans les ouvertures h et
        # sur le bord complémentaire F de la première, comme entre deux parois.
        self.rectangularWall(largeur, prise - self.thickness, "heFe", move="up")
        self.rectangularWall(largeur, prise, "feee", move="up")

    def _photophore(self):
        x, y, h = self.x, self.y, self.h
        empilable = self.bottom_edge == "s"

        # s : pieds inférieurs et trous pour le fond ; S : encoches supérieures complémentaires.
        # h/e : fond emboîté classique, haut droit.
        t1, t2, t3, t4 = ("SSSS" if empilable else "eeee")
        b = self.edges["s" if empilable else "h"]
        sideedge = "F"

        if self.outside:
            self.x = x = self.adjustSize(x, sideedge, sideedge)
            self.y = y = self.adjustSize(y)
            self.h = h = self.adjustSize(h, b, t1)

        with self.saved_context():
            self.rectangularWall(x, h, [b, sideedge, t1, sideedge],
                                 ignore_widths=[1, 6], move="up")
            self.rectangularWall(x, h, [b, sideedge, t3, sideedge],
                                 ignore_widths=[1, 6], move="up")

            if self.bottom_edge != "e":
                self.rectangularWall(x, y, "ffff", move="up")
            self.lid(x, y)

        self.rectangularWall(x, h, [b, sideedge, t3, sideedge],
                             ignore_widths=[1, 6], move="right only")
        self.rectangularWall(y, h, [b, "f", t2, "f"],
                             ignore_widths=[1, 6], move="up")
        self.rectangularWall(y, h, [b, "f", t4, "f"],
                             ignore_widths=[1, 6], move="up")
