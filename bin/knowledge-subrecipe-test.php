<?php
// Production cards, « Sous-recettes » tab: the list (GET /subrecipes, as the Panel reads it) and each sub-recipe's technical sheet
// (GET /subrecipes/{id}/technical-sheet/raw), shown by the product sheet's page without baking or sales. The product sheet links
// each sub-recipe card to that page. Fictitious data. Writes kitchen-subrecipes.html and kitchen-subrecipe-sheet.html for the
// browser check.
require __DIR__.'/../vendor/autoload.php';
$_SERVER['SERVER_NAME']='localhost';$_SERVER['REQUEST_METHOD']='GET';$_GET['url']='knowledge/recipes';
foreach(['JWT_SECRET','JWT_ISSUER','JWT_ACCESS_TOKEN_EXPIRY','JWT_REFRESH_TOKEN_EXPIRY','DEFAULT_COUNTRY','CURRENCY','CURRENCY_SYMBOL','APP_NAME','APP_DESC'] as $key)$_ENV[$key]='';
require __DIR__.'/../config/app.php';require __DIR__.'/../src/core/Support/functions.php';
use App\Kitchen\core\Support\{GlobalRegistry,DeviceMode,ShopClock};
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\app\Models\Knowledge\Product\ProductDetailModel;
use App\Kitchen\app\Repositories\Knowledge\Product\TechnicalSheetRepository;
use App\Kitchen\app\Repositories\Knowledge\Recipe\RecipeRepository;
GlobalRegistry::set('user',['shop_id'=>2,'device_id'=>7]);DeviceMode::rules()->applyConfig(null);ShopClock::remember(2,'2026-12-05');
$container=require __DIR__.'/../src/core/Container/Container.php';$controller=$container->get(\App\Kitchen\app\Http\Controllers\Controller::class);
$count=0;$check=function($ok,$message)use(&$count){++$count;if(!$ok)throw new RuntimeException($message);};
$dir=getenv('KITCHEN_DAY_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-day-mvp';if(!is_dir($dir))mkdir($dir,0777,true);
$xpText=fn($xp,$query)=>trim(preg_replace('/\s+/u',' ',$xp->evaluate('string('.$query.')')));
$dom=function($html){$dom=new DOMDocument();@$dom->loadHTML('<?xml encoding="utf-8">'.$html);return new DOMXPath($dom);};

$ing=fn($id,$name,$q,$unit='g',$allergens=[])=>['ingredient_id'=>$id,'name'=>$name,'type'=>'ingredient','recipe_quantity'=>$q,'unit_name'=>$unit,'allergens'=>$allergens];
$steps=fn(...$texts)=>array_map(fn($text,$i)=>['step_number'=>$i+1,'step_description'=>$text],$texts,array_keys($texts));
// Enrobage noisette (702): a 1 040 g batch that uses its own sub-recipe, Praliné maison (703).
$sheet702=['object'=>['id'=>702,'name'=>'Enrobage noisette','storage_name'=>'Chambre froide','storage_temperature'=>4],
 'recipe'=>['id'=>702,'name'=>'Enrobage noisette','is_subrecipe'=>1,'yield_quantity'=>1040,'unit_name'=>'g','elements'=>[
  $ing(2,'Noisettes concassées',240,'g',['nuts']),$ing(3,'Chocolat noir',300),$ing(4,'Chocolat au lait',300,'g',['milk']),
  ['recipe_id'=>703,'name'=>'Praliné maison','type'=>'sub-recipe','recipe_quantity'=>80,'yield_quantity'=>200,'unit_name'=>'g','elements'=>[$ing(6,'Noisettes',100,'g',['nuts']),$ing(7,'Sucre',100)]]]],
 'preparation'=>['types'=>[['id'=>1,'name'=>'Fonte','duration_second'=>480]],'steps'=>$steps('Fondre les chocolats à 45 °C.','Ajouter le praliné et les noisettes.')],
 'photos'=>['main_photo'=>'r2://recipes/enrobage.jpg','photo_1'=>'https://img.example/enrobage-1.jpg'],'competences'=>[['id'=>3,'name'=>'Tempérage du chocolat']]];
$sheet703=['object'=>['id'=>703,'name'=>'Praliné maison'],'preparation'=>['types'=>[['id'=>1,'name'=>'Torréfaction','duration_second'=>900]],'steps'=>$steps('Torréfier les noisettes.','Cuire le sucre à sec.')],'photos'=>[],'competences'=>[]];

$api=new class extends ApiClient{public array $calls=[];public array $answers=[];public function __construct(){}
 public function get($path,$decode=true){$this->calls[]=$path;foreach($this->answers as $pattern=>$answer)if(preg_match($pattern,$path)){if($answer instanceof Throwable)throw $answer;return $answer;}return ['success'=>false,'data'=>null];}};

// ---- The list: GET /subrecipes, sorted by name, malformed items skipped; a failed answer throws (the page says « try again »).
$api->answers=['~^/subrecipes\?lang_code=fr$~'=>['success'=>true,'data'=>[['id'=>705,'name'=>'Décor'],['id'=>702,'name'=>'Enrobage noisette'],['id'=>0,'name'=>'Sans id'],['id'=>9,'name'=>'  '],['id'=>703,'name'=>'Crème pâtissière'],'x']]];
$list=(new RecipeRepository($api))->getAll('fr');
$check($api->calls===['/subrecipes?lang_code=fr'],'The list reads the swagger route GET /subrecipes: '.implode(' ',$api->calls));
$check(array_map(fn($r)=>[$r->getId(),$r->getName()],$list)===[[703,'Crème pâtissière'],[705,'Décor'],[702,'Enrobage noisette']],'Sorted by name, items without id or name skipped');
foreach([['success'=>false,'code'=>403],['success'=>true,'data'=>null]] as $bad){
 $api->answers=['~^/subrecipes~'=>$bad];$thrown=false;try{(new RecipeRepository($api))->getAll('fr');}catch(RuntimeException $error){$thrown=true;}
 $check($thrown,'A failed or malformed list throws instead of looking empty');
}

// ---- The sheet: one read of its own sheet, then one per sub-recipe inside it; no webshop image, no baking parameters.
$api->calls=[];$api->answers=['~^/subrecipes/702/technical-sheet/raw\?lang_code=fr$~'=>['success'=>true,'data'=>$sheet702],'~^/subrecipes/703/technical-sheet/raw~'=>['success'=>true,'data'=>$sheet703]];
$sheet=(new TechnicalSheetRepository($api))->getSubrecipeById(702,'fr');
$check($api->calls===['/subrecipes/702/technical-sheet/raw?lang_code=fr','/subrecipes/703/technical-sheet/raw?lang_code=fr'],'Its sheet, then its own sub-recipe’s, nothing else: '.implode(' ',$api->calls));
$check($sheet instanceof ProductDetailModel&&$sheet->isSubrecipe()&&$sheet->getName()==='Enrobage noisette'&&$sheet->getId()===702,'A sub-recipe sheet, named');
$check($sheet->getMainProductPhotoUrl()===rtrim(SHARED_FILES_URL,'/').'/recipes/enrobage.jpg','Its main photo is the sheet’s main photo (r2:// resolved)');
$cards=$sheet->getWorkPlan()['cards'];
$check(array_column($cards,'name')===['Praliné maison','Enrobage noisette']&&$cards[0]['steps']===['Torréfier les noisettes.','Cuire le sucre à sec.']&&$cards[1]['final'],'The praliné first, with its steps from its own sheet; the sub-recipe’s own recipe last');
$check($sheet->getAllAllergens()===['nuts','milk'],'Allergens of every level');
$api->calls=[];$api->answers=['~^/subrecipes/77/~'=>['success'=>true,'data'=>['recipe'=>['name'=>'Sans objet','elements'=>[]]]]];
$bare=(new TechnicalSheetRepository($api))->getSubrecipeById(77,'fr');
$check($bare->getId()===77&&$bare->getName()==='Sans objet','Without an object, the id and the recipe’s name stand in');
$api->answers=['~^/subrecipes/78/~'=>['success'=>false,'data'=>null]];
$check((new TechnicalSheetRepository($api))->getSubrecipeById(78,'fr')===null,'A sheet that does not answer: no page (404)');
$product=new ProductDetailModel(['object'=>['id'=>1,'name'=>'P']]);
$check(!$product->isSubrecipe()&&$product->getKind()==='product','A product sheet stays a product sheet');

// ---- Routes.
$dispatcher=FastRoute\simpleDispatcher(require __DIR__.'/../src/core/Bootstrap/routes.php');
$route=fn($uri)=>$dispatcher->dispatch('GET',$uri);
$check($route('/knowledge/recipes')[0]===FastRoute\Dispatcher::FOUND&&$route('/knowledge/recipes')[1]['controller']===\App\Kitchen\app\Http\Controllers\Knowledge\Recipe\RecipeController::class,'GET /knowledge/recipes is the list');
$check($route('/knowledge/recipes/702')[1]['controller']===\App\Kitchen\app\Http\Controllers\Knowledge\Recipe\TechnicalSheetController::class&&$route('/knowledge/recipes/702')[2]==['id'=>'702'],'GET /knowledge/recipes/{id} is the sheet');

// ---- The pages, in every language.
foreach(['fr','pl','en','nl','it'] as $lang){
 GlobalRegistry::set('lang_code',$lang);
 // The list, with the two tabs.
 $_GET['url']='knowledge/recipes';ob_start();$controller->view('knowledge/recipe/overview',['recipes'=>$list,'catalog_unavailable'=>false]);$html=ob_get_clean();$xp=$dom($html);
 $check($xp->query('//nav[contains(@class,"kn-tabs")]/a')->length===2&&$xp->query('//nav[contains(@class,"kn-tabs")]/a[@data-knowledge-tab="subrecipes"][@aria-current="page"][contains(@href,"/knowledge/recipes")]')->length===1&&$xp->query('//nav[contains(@class,"kn-tabs")]/a[@data-knowledge-tab="products"][@aria-current="false"][contains(@href,"/knowledge/products")]')->length===1,$lang.': two tabs, « Sous-recettes » open');
 $check($xp->query('//ul[@id="subrecipesGrid"]/li/a[contains(@class,"ksr-card")]')->length===3&&$xp->query('//a[contains(@href,"/knowledge/recipes/702")]')->length===1,$lang.': one tile per sub-recipe, each opening its sheet');
 $check($xp->query('//input[@id="subrecipeSearch"]')->length===1&&$xp->query('//label[@for="subrecipeSearch"]')->length===1,$lang.': the search field has its label');
 $check($xp->query('//nav[contains(@class,"app-tabbar-bar")]//a[contains(@class,"app-tab--production_cards")][contains(@class,"is-active")]')->length===1,$lang.': the bottom tab « Fiches de production » stays lit');
 $check(!preg_match('/subrecipes_|search_subrecipes|production_cards_tabs/',$html),$lang.': every text translated');
 if($lang==='fr'){$check($xpText($xp,'//nav[contains(@class,"kn-tabs")]')==='Produits Sous-recettes'&&$xpText($xp,'//*[@id="subrecipeCount"]')==='3 sous-recettes','fr: « Produits », « Sous-recettes », the count');file_put_contents($dir.'/kitchen-subrecipes.html',$html);}
 // Unavailable and empty lists say so.
 ob_start();$controller->view('knowledge/recipe/overview',['recipes'=>[],'catalog_unavailable'=>true]);$xp=$dom(ob_get_clean());
 $check($xp->query('//p[@role="alert"][normalize-space()]')->length===1&&$xp->query('//a[contains(@href,"/knowledge/recipes")][not(contains(@href,"/knowledge/recipes/"))]')->length>=2,$lang.': unavailable list, with a retry link');
 ob_start();$controller->view('knowledge/recipe/overview',['recipes'=>[],'catalog_unavailable'=>false]);$xp=$dom(ob_get_clean());
 $check($xp->query('//p[contains(@class,"ksr-empty")][@role="status"]')->length===1&&$xp->query('//ul[@id="subrecipesGrid"]')->length===0,$lang.': empty list says so');
 // The products list has the same tabs, « Produits » open.
 $_GET['url']='knowledge/products';ob_start();$controller->view('knowledge/product/overview',['products'=>[],'catalog_unavailable'=>false]);$xp=$dom(ob_get_clean());
 $check($xp->query('//nav[contains(@class,"kn-tabs")]/a[@data-knowledge-tab="products"][@aria-current="page"]')->length===1,$lang.': the products list shows the tabs, « Produits » open');

 // The sub-recipe's sheet: the product sheet without baking and sales.
 $_GET['url']='knowledge/recipes/702';ob_start();$controller->view('knowledge/product/detail',['product'=>$sheet]);$html=ob_get_clean();$xp=$dom($html);
 $check($xp->query('//a[contains(@class,"fiche-back")][substring(@href,string-length(@href)-17)="/knowledge/recipes"]')->length===1,$lang.': back to the sub-recipe list');
 $check($xp->query('//section[@id="ficheBakingPanel"]')->length===0&&$xp->query('//a[@href="#ficheBakingPanel"]')->length===0&&$xp->query('//section[@id="ficheSales"]')->length===0,$lang.': no baking, no sales');
 $check($xp->query('//nav[contains(@class,"fiche-section-nav")]/a[@href="#ficheGeneralPanel"]')->length===1&&$xp->query('//nav[contains(@class,"fiche-section-nav")]/a[@href="#ficheGallery"]')->length===1,$lang.': recipe and photos in the section bar');
 $check($xp->query('//input[@id="ficheRecipePieces"]')->length===0,$lang.': no piece count (its yield is a weight)');
 $check($xp->query('//div[@data-fiche-fact="yield"]')->length===1&&$xp->query('//div[@data-fiche-fact="storage"]')->length===1,$lang.': its yield and storage among the facts');
 $check($xp->query('//article[@data-kux-work]')->length===2&&$xp->query('//article[@data-kux-work="1"]//a[@data-subrecipe-sheet="703"][contains(@href,"/knowledge/recipes/703")]')->length===1&&$xp->query('//article[@data-kux-work="2"]//a[@data-subrecipe-sheet]')->length===0,$lang.': two cards; the praliné opens its own sheet, the last card does not');
 $check($xp->query('//nav[contains(@class,"app-tabbar-bar")]//a[contains(@class,"app-tab--production_cards")][contains(@class,"is-active")]')->length===1,$lang.': the bottom tab stays lit on the sheet');
 $check(!preg_match('/back_to_subrecipes|open_subrecipe_sheet|recipe_work_/',$html),$lang.': every text translated on the sheet');
 if($lang==='fr'){
  $check($xpText($xp,'//p[contains(@class,"fiche-category-label")]')==='Sous-recette'&&$xpText($xp,'//h1')==='Enrobage noisette'&&$xpText($xp,'//div[@data-fiche-fact="yield"]/dd')==='1 040 g','fr: « Sous-recette », its name, « 1 040 g »');
  $check(str_contains($xpText($xp,'//article[@data-kux-work="2"]//header//small'),'Sous-recette')&&!str_contains($html,'Recette du produit'),'fr: the last card is the sub-recipe, not « Recette du produit »');
  $check($xpText($xp,'//article[@data-kux-work="1"]//a[@data-subrecipe-sheet]')==='Fiche technique de la sous-recette','fr: « Fiche technique de la sous-recette »');
  file_put_contents($dir.'/kitchen-subrecipe-sheet.html',$html);
 }
}

// ---- The product sheet: unchanged sections, and its sub-recipe cards open their sheet.
GlobalRegistry::set('lang_code','fr');$_GET['url']='knowledge/products/501';
$productSheet=new ProductDetailModel(['object'=>['id'=>501,'name'=>'Bûche'],'recipe'=>['id'=>501,'yield_quantity'=>1,'elements'=>[
 ['recipe_id'=>702,'name'=>'Enrobage noisette','type'=>'sub-recipe','recipe_quantity'=>150,'yield_quantity'=>1040,'unit_name'=>'g','elements'=>[$ing(3,'Chocolat noir',300)]],
 ['name'=>'Sans id','type'=>'sub-recipe','recipe_quantity'=>1,'unit_name'=>'g','elements'=>[]]]],'baking_available'=>false,'baking'=>['stages'=>[],'local'=>[]]]);
ob_start();$controller->view('knowledge/product/detail',['product'=>$productSheet]);$html=ob_get_clean();$xp=$dom($html);
$check($xp->query('//section[@id="ficheBakingPanel"]')->length===1&&$xp->query('//input[@id="ficheRecipePieces"]')->length===1&&$xp->query('//a[contains(@class,"fiche-back")][contains(@href,"/knowledge/products")]')->length===1,'Product sheet: baking, piece count and back link unchanged');
$check($xp->query('//a[@data-subrecipe-sheet="702"][contains(@href,"/knowledge/recipes/702")]')->length===1&&$xp->query('//a[@data-subrecipe-sheet]')->length===1,'Product sheet: the sub-recipe card opens its sheet; one without id has no link');
$check($xpText($xp,'//p[contains(@class,"fiche-category-label")]')!=='Sous-recette','Product sheet: its own category');
echo "PASS: $count sub-recipe sheet checks\n";
