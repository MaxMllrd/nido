<?php

declare(strict_types=1);

namespace OCA\Nido\Controller;

use OC\Authentication\Token\IProvider;
use OC\User\Session;
use OCA\Nido\Nido;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\AnonRateLimit;
use OCP\AppFramework\Http\Attribute\BruteForceProtection;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\RedirectResponse;
use OCP\Authentication\Token\IToken;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\Security\ISecureRandom;

/** Les deux entrées par billet. Un billet refusé compte comme un mot de passe raté. */
class EntreeController extends Controller {
	private const NOM = 'Nido (écran Drive)';
	private const DUREE = 12 * 3600;

	public function __construct(
		IRequest $request,
		private Nido $nido,
		private Session $session,
		private IProvider $jetons,
		private ISecureRandom $hasard,
		private IURLGenerator $adresses,
	) {
		parent::__construct('nido', $request);
	}

	/** Pour le navigateur et les applis iPhone et PC : ouvre une session, puis la page voulue. */
	#[PublicPage]
	#[NoCSRFRequired]
	#[UseSession]
	#[BruteForceProtection(action: 'nido')]
	#[AnonRateLimit(limit: 30, period: 60)]
	#[FrontpageRoute(verb: 'GET', url: '/entrer')]
	public function entrer(string $billet = '', string $suite = '/'): RedirectResponse {
		$suite = Nido::chemin($suite);
		$user = $this->nido->echanger($billet);
		if ($user === null) {
			$refus = new RedirectResponse($this->adresses->linkToRouteAbsolute('core.login.showLoginForm', ['redirect_url' => $suite]));
			$refus->throttle();
			return $refus;
		}
		$uid = $user->getUID();
		$this->session->completeLogin($user, ['loginName' => $uid, 'password' => '']);
		$this->session->createSessionToken($this->request, $uid, $uid);
		$this->session->createRememberMeToken($user);
		// La personne n'a pas de mot de passe ici : ne jamais le lui redemander.
		$jeton = $this->jetons->getToken($this->session->getSession()->getId());
		$jeton->setScope([IToken::SCOPE_SKIP_PASSWORD_VALIDATION => true, IToken::SCOPE_FILESYSTEM => true]);
		$this->jetons->updateToken($jeton);
		return new RedirectResponse($this->adresses->getAbsoluteURL($suite));
	}

	/** Pour l'écran Drive de Nido : une clé de 12 heures, gardée en mémoire par la page. */
	#[PublicPage]
	#[NoCSRFRequired]
	#[BruteForceProtection(action: 'nido')]
	#[AnonRateLimit(limit: 30, period: 60)]
	#[FrontpageRoute(verb: 'POST', url: '/cle')]
	public function cle(string $billet = ''): JSONResponse {
		$user = $this->nido->echanger($billet);
		if ($user === null) {
			$refus = new JSONResponse([], Http::STATUS_FORBIDDEN);
			$refus->throttle();
			return $refus;
		}
		$uid = $user->getUID();
		foreach ($this->jetons->getTokenByUser($uid) as $ancien) {
			if ($ancien->getName() === self::NOM && $ancien->getLastCheck() < time() - self::DUREE) {
				$this->jetons->invalidateTokenById($uid, $ancien->getId());
			}
		}
		$cle = $this->hasard->generate(72, ISecureRandom::CHAR_ALPHANUMERIC);
		$this->jetons->generateToken($cle, $uid, $uid, null, self::NOM, IToken::PERMANENT_TOKEN, IToken::DO_NOT_REMEMBER, null, time() + self::DUREE);
		return new JSONResponse(['compte' => $uid, 'cle' => $cle]);
	}
}
