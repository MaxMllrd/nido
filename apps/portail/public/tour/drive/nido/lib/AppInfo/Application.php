<?php

declare(strict_types=1);

namespace OCA\Nido\AppInfo;

use OCA\Nido\Bouton;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;

class Application extends App implements IBootstrap {
	public function __construct() {
		parent::__construct('nido');
	}

	public function register(IRegistrationContext $context): void {
		$context->registerAlternativeLogin(Bouton::class);
	}

	public function boot(IBootContext $context): void {
	}
}
