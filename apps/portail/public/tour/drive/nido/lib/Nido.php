<?php

declare(strict_types=1);

namespace OCA\Nido;

use OCP\Http\Client\IClientService;
use OCP\IUser;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Le lien avec Nido. Ses réglages sont écrits par l'installateur, lisibles seulement ici. */
class Nido {
	private ?array $reglages = null;

	public function __construct(
		private IClientService $clients,
		private IUserManager $comptes,
		private LoggerInterface $journal,
	) {
	}

	private function reglage(string $nom): string {
		$this->reglages ??= json_decode((string)@file_get_contents('/run/secrets/nido'), true) ?: [];
		return (string)($this->reglages[$nom] ?? '');
	}

	public function portail(): string {
		return $this->reglage('portail');
	}

	/** Un chemin de ce site, et rien d'autre : jamais une adresse extérieure. */
	public static function chemin(string $voulu): string {
		return preg_match('#^/(?![/\\\\])[^\x00-\x20\\\\]*$#', $voulu) ? $voulu : '/';
	}

	/** Le compte à qui Nido a donné ce billet, ou null. Le billet est détruit par cet appel. */
	public function echanger(string $billet): ?IUser {
		if (!preg_match('/^[0-9a-f]{64}$/', $billet) || $this->reglage('jeton') === '') {
			return null;
		}
		try {
			$reponse = $this->clients->newClient()->post($this->reglage('url') . '/rest/v1/rpc/drive_echanger', [
				'headers' => ['apikey' => $this->reglage('cle'), 'Content-Type' => 'application/json'],
				'body' => json_encode(['p_jeton' => $this->reglage('jeton'), 'p_billet' => $billet]),
				'timeout' => 10,
				'nextcloud' => ['allow_local_address' => $this->reglage('essai') === 'oui'],
			]);
			$compte = json_decode((string)$reponse->getBody(), true);
		} catch (\Exception $e) {
			$this->journal->error('Nido ne répond pas : ' . $e->getMessage(), ['app' => 'nido']);
			return null;
		}
		$user = is_string($compte) ? $this->comptes->get($compte) : null;
		return $user !== null && $user->isEnabled() ? $user : null;
	}
}
