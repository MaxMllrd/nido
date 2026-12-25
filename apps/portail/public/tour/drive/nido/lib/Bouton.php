<?php

declare(strict_types=1);

namespace OCA\Nido;

use OCP\Authentication\IAlternativeLogin;
use OCP\IRequest;

/** « Entrer avec Nido », sur la page de connexion : celle du navigateur comme celle des applis iPhone et PC. */
class Bouton implements IAlternativeLogin {
	public function __construct(
		private IRequest $request,
		private Nido $nido,
	) {
	}

	public function getLabel(): string {
		return 'Entrer avec Nido';
	}

	public function getLink(): string {
		// Nido y renvoie avec un billet, vers la page que la personne voulait ouvrir.
		$suite = Nido::chemin((string)$this->request->getParam('redirect_url', ''));
		return $this->nido->portail() . '/#drive?entrer=' . rawurlencode($suite);
	}

	public function getClass(): string {
		return '';
	}

	public function load(): void {
	}
}
