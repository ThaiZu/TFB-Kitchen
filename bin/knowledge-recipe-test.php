<?php
// Product sheet, « Recette »: one line (title, piece count, printer), then one card per preparation in work order, each
// sub-recipe with what the product needs of it, its own elements brought to that amount (the API's required_quantity, else the
// ratio from its yield or from its elements), its times, steps, photos and competence from its own technical sheet
// (GET /subrecipes/{id}/technical-sheet/raw), and the product's recipe last. « Imprimer la recette » shows the 80 mm ticket.
// Fictitious recipe. Writes kitchen-recipe.html for the browser check.
require __DIR__.'/../vendor/autoload.php';
$_SERVER['SERVER_NAME']='localhost';$_SERVER['REQUEST_METHOD']='GET';$_GET['url']='knowledge/products/501';
foreach(['JWT_SECRET','JWT_ISSUER','JWT_ACCESS_TOKEN_EXPIRY','JWT_REFRESH_TOKEN_EXPIRY','DEFAULT_COUNTRY','CURRENCY','CURRENCY_SYMBOL','APP_NAME','APP_DESC'] as $key)$_ENV[$key]='';
require __DIR__.'/../config/app.php';require __DIR__.'/../src/core/Support/functions.php';
use App\Kitchen\core\Support\{GlobalRegistry,DeviceMode,ShopClock,ShiftSession};
use App\Kitchen\app\Http\Controllers\Knowledge\Product\RecipePrintController;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\app\Models\Knowledge\Product\{ProductDetailModel,RecipeWorkPlan};
use App\Kitchen\app\Repositories\Knowledge\Product\TechnicalSheetRepository;
GlobalRegistry::set('user',['shop_id'=>2,'device_id'=>7]);DeviceMode::rules()->applyConfig(null);ShopClock::remember(2,'2026-12-05');
$container=require __DIR__.'/../src/core/Container/Container.php';$controller=$container->get(\App\Kitchen\app\Http\Controllers\Controller::class);
$count=0;$check=function($ok,$message)use(&$count){++$count;if(!$ok)throw new RuntimeException($message);};
$dir=getenv('KITCHEN_DAY_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-day-mvp';if(!is_dir($dir))mkdir($dir,0777,true);

$ing=fn($id,$name,$q,$unit='g',$required=null,$allergens=[])=>['ingredient_id'=>$id,'name'=>$name,'type'=>'ingredient','recipe_quantity'=>$q,'required_quantity'=>$required,'unit_name'=>$unit,'allergens'=>$allergens];
$recipe=['id'=>701,'name'=>'Bûche praliné','is_subrecipe'=>0,'yield_quantity'=>1,'id_unit'=>3,'elements'=>[
 $ing(1,'Insert praliné',1,'pcs',1),
 // With its yield and the API's required quantities: 240 g × 150 g ÷ 1040 g = 34,615 g.
 ['recipe_id'=>702,'name'=>'Enrobage noisette','type'=>'sub-recipe','recipe_quantity'=>150,'yield_quantity'=>1040,'unit_name'=>'g','elements'=>[
  $ing(2,'Noisettes concassées',240,'g',34.615,['nuts']),$ing(3,'Chocolat noir',300,'g',43.269),$ing(4,'Chocolat au lait',300,'g',43.269,['milk']),$ing(5,'Huile de pépins',120,'g',17.308),
  // A sub-recipe inside: its elements without required quantities, worked out from its yield.
  ['recipe_id'=>703,'name'=>'Praliné maison','type'=>'sub-recipe','recipe_quantity'=>80,'yield_quantity'=>200,'unit_name'=>'g','elements'=>[$ing(6,'Noisettes',100,'g',null,['nuts']),$ing(7,'Sucre',100)]],
 ]],
 // Without a yield: the elements in grams make the batch, 1300 g.
 ['recipe_id'=>704,'name'=>'Ganache montée','type'=>'sub-recipe','recipe_quantity'=>50,'yield_quantity'=>null,'unit_name'=>'g','elements'=>[$ing(8,'Chocolat blanc',300),$ing(9,'Crème 35 %',1000,'g',null,['milk'])]],
 // Without a yield and in another unit: the batch is unknown, the element stays as entered.
 ['recipe_id'=>705,'name'=>'Décor','type'=>'sub-recipe','recipe_quantity'=>1,'yield_quantity'=>null,'unit_name'=>'pcs','elements'=>[$ing(10,'Pâte d’amande',30)]],
]];
$types=fn(...$pairs)=>array_map(fn($pair,$i)=>['id'=>$i+1,'name'=>$pair[0],'duration_second'=>$pair[1]],$pairs,array_keys($pairs));
$steps=fn(...$texts)=>array_map(fn($text,$i)=>['step_number'=>$i+1,'step_description'=>$text],$texts,array_keys($texts));
$sheets=[
 704=>['preparation'=>['types'=>$types(['Chauffe',300],['Repos au froid',43200],['Foisonnement',240]),
   // Given out of order: the card follows step_number.
   'steps'=>array_reverse($steps('Porter la crème à frémissement.','Verser sur le chocolat blanc en trois fois.','Filmer au contact et laisser 12 h au froid.',str_repeat('Fold the fruit into the dough. ', 8)))],
  'photos'=>['main_photo'=>'r2://recipes/ganache.jpg','photo_1'=>'https://img.example/ganache-1.jpg','photo_2'=>'','photo_3'=>null],'competences'=>[['id'=>1,'name'=>'Foisonnement des crèmes']]],
 703=>['preparation'=>['types'=>$types(['Torréfaction',900],['Caramélisation',600],['Mixage',360]),'steps'=>$steps('Torréfier les noisettes 15 min à 150 °C.','Cuire le sucre à sec, ajouter les noisettes.','Refroidir puis mixer.')],
  'photos'=>[],'competences'=>[],'object'=>['required_competences'=>[['id'=>2,'name'=>'Cuisson du sucre']]]],
 702=>['preparation'=>['types'=>$types(['Fonte',480],['Mise au point',600]),'steps'=>$steps('Fondre les chocolats à 45 °C.','Ajouter l’huile, le praliné et les noisettes.','Utiliser entre 30 et 32 °C.')],
  'photos'=>['photo_1'=>'https://img.example/enrobage.jpg'],'competences'=>[['id'=>3,'name'=>'Tempérage du chocolat']]],
 // 705 (Décor): its sheet did not answer, the card keeps its quantities only.
];
$data=['object'=>['id'=>501,'name'=>'Bûche praliné 16 cm'],'recipe'=>$recipe,'subrecipe_sheets'=>$sheets,
 'preparation'=>['types'=>$types(['Montage',900],['Congélation',10800],['Trempage',600]),'steps'=>$steps('Pocher la ganache dans les moules.','Poser l’insert praliné au centre.','Congeler 3 h.','Démouler et tremper dans l’enrobage.')],
 'photos'=>['main_photo'=>'https://img.example/buche-main.jpg','photo_1'=>'https://img.example/buche-1.jpg','photo_2'=>'https://img.example/buche-2.jpg'],
 'competences'=>[['id'=>4,'name'=>'Montage d’entremets']],'baking_available'=>false,'baking'=>['stages'=>[],'local'=>[]]];

// The plan itself.
$plan=(new ProductDetailModel($data))->getWorkPlan();$cards=$plan['cards'];
$check(array_column($cards,'name')===['Ganache montée','Praliné maison','Enrobage noisette','Décor','Bûche praliné 16 cm'],'Work order: the 12 h ganache first, the praliné before the coating that uses it, the product last: '.implode(', ',array_column($cards,'name')));
$check(array_column($cards,'number')===[1,2,3,4,5]&&$cards[4]['final']===true,'Numbered in that order, the product card last');
$near=fn($a,$b)=>$a!==null&&abs($a-$b)<0.001;
$rows=fn($card)=>array_column($card['rows'],'quantity','name');
$check($near($cards[2]['quantity'],150)&&$near($rows($cards[2])['Noisettes concassées'],34.615)&&$near($rows($cards[2])['Huile de pépins'],17.308),'The coating: 150 g for one piece, its elements from the API’s required quantities');
$check($near($cards[1]['quantity'],80*150/1040)&&$near($rows($cards[1])['Sucre'],100*(80*150/1040)/200),'The praliné inside it: worked out from its yield');
$check($near($cards[0]['quantity'],50)&&$near($rows($cards[0])['Crème 35 %'],1000*50/1300)&&$near($cards[0]['batch'],1300),'Without a yield, the ganache’s elements in grams make its 1 300 g batch');
$check($rows($cards[3])['Pâte d’amande']===null&&$cards[3]['batch']===null,'Unknown batch: the décor’s element is not scaled');
$check(array_column($cards[2]['rows'],'ref','name')['Praliné maison']===2&&array_column($cards[4]['rows'],'ref','name')['Ganache montée']===1&&array_column($cards[4]['rows'],'ref','name')['Décor']===4,'A sub-recipe row names its preparation number');
$check(($cards[1]['used_by']??null)===3&&($cards[0]['used_by']??null)===5,'Each preparation knows where it goes');
// A step is a list of parts: text, and amounts that follow the recipe (RecipeWorkPlan::amounts).
$stepText=fn($step)=>implode('',array_map(fn($part)=>isset($part['q'])?(string)round($part['q'],3):$part['t'],$step));
$check(array_map($stepText,array_slice($cards[0]['steps'],0,3))===['Porter la crème à frémissement.','Verser sur le chocolat blanc en trois fois.','Filmer au contact et laisser 12 h au froid.']&&count($cards[0]['steps'])===4,'Steps follow step_number');
$check(array_column($cards[0]['times'],2)===['5 min','12 h','4 min']&&$cards[3]['times']===[]&&$cards[3]['steps']===[],'Times formatted; a sheet that did not answer leaves no times or steps');
$check($cards[0]['photos']===[rtrim(SHARED_FILES_URL,'/').'/recipes/ganache.jpg','https://img.example/ganache-1.jpg'],'Photos: r2:// resolved, empty slots skipped');
$check($cards[0]['competences']===['Foisonnement des crèmes']&&$cards[1]['competences']===['Cuisson du sucre']&&$cards[4]['competences']===['Montage d’entremets'],'Competences from the sheet, its object, or the product');
$check($cards[4]['photos']===['https://img.example/buche-1.jpg','https://img.example/buche-2.jpg'],'The product card shows the recipe photos (the main one stays at the top of the sheet)');
$check($plan["steps"]===14&&$plan["allergens"]===["milk","nuts"],'14 steps in all; allergens of every level');
$check(RecipeWorkPlan::duration(22)==='22 s'&&RecipeWorkPlan::duration(300)==='5 min'&&RecipeWorkPlan::duration(5400)==='1 h 30'&&RecipeWorkPlan::duration(43200)==='12 h'&&RecipeWorkPlan::duration(0)==='','Durations read like the mockup');
$check((new ProductDetailModel($data))->getAllAllergens()===['nuts','milk'],'Allergens of a sub-recipe inside a sub-recipe count too');
// The same sub-recipe twice: one card, both amounts added up.
$twice=['object'=>['id'=>9,'name'=>'Tarte'],'recipe'=>['id'=>9,'yield_quantity'=>1,'elements'=>[
 ['recipe_id'=>900,'name'=>'Crème','type'=>'sub-recipe','recipe_quantity'=>100,'yield_quantity'=>1000,'unit_name'=>'g','elements'=>[$ing(1,'Lait',800)]],
 ['recipe_id'=>900,'name'=>'Crème','type'=>'sub-recipe','recipe_quantity'=>50,'yield_quantity'=>1000,'unit_name'=>'g','elements'=>[$ing(1,'Lait',800)]]]]];
$double=(new ProductDetailModel($twice))->getWorkPlan()['cards'];
$check(count($double)===2&&$near($double[0]['quantity'],150)&&$near($double[0]['rows'][0]['quantity'],120),'The same sub-recipe twice is one card for both amounts');
$check((new ProductDetailModel(['object'=>['id'=>3,'name'=>'Pain']]))->getWorkPlan()['cards'][0]['rows']===[],'No recipe: one empty product card, no error');

// The repository reads each sub-recipe's sheet once, through the swagger route, and keeps going when one fails.
$api=new class extends ApiClient{public array $calls=[];public array $sheet=[];public function __construct(){}
 public function get($path,$decode=true){$this->calls[]=$path;
  if(preg_match('~^/products/501/technical-sheet/raw~',$path))return ['success'=>true,'data'=>$this->sheet];
  if(preg_match('~^/subrecipes/(\d+)/technical-sheet/raw\?lang_code=fr$~',$path,$m)){if($m[1]==='705')throw new RuntimeException('down');return ['success'=>true,'data'=>['preparation'=>['types'=>[],'steps'=>[['step_number'=>1,'step_description'=>'Étape '.$m[1]]]],'photos'=>[],'competences'=>[],'recipe'=>['elements'=>[]]]];}
  return ['success'=>false,'data'=>null];}};
$api->sheet=['object'=>['id'=>501,'name'=>'Bûche praliné 16 cm'],'recipe'=>$recipe];
$read=(new TechnicalSheetRepository($api))->getById(501,'fr');
$subCalls=array_values(array_filter($api->calls,fn($path)=>str_starts_with($path,'/subrecipes/')));
$check($subCalls===['/subrecipes/702/technical-sheet/raw?lang_code=fr','/subrecipes/703/technical-sheet/raw?lang_code=fr','/subrecipes/704/technical-sheet/raw?lang_code=fr','/subrecipes/705/technical-sheet/raw?lang_code=fr'],'One read per sub-recipe, nested ones included: '.implode(' ',$subCalls));
$check($api->calls[1]==='/products/501/webshop-image','The product image is still read right after the sheet');
$readCards=array_column($read->getWorkPlan()['cards'],'steps','name');
$check(array_map($stepText,$readCards['Praliné maison'])===['Étape 703']&&$readCards['Décor']===[],'Steps come from each sheet; a sheet that fails leaves its card without steps');
$many=$recipe;$many['elements']=array_map(fn($i)=>['recipe_id'=>800+$i,'name'=>'Base '.$i,'type'=>'sub-recipe','recipe_quantity'=>1,'unit_name'=>'g','elements'=>[]],range(1,15));
$api->calls=[];$api->sheet=['object'=>['id'=>501,'name'=>'X'],'recipe'=>$many];(new TechnicalSheetRepository($api))->getById(501,'fr');
$check(count(array_filter($api->calls,fn($path)=>str_starts_with($path,'/subrecipes/')))===12,'At most 12 sub-recipe sheets per product');

// The page, in every language.
$xpText=fn($xp,$query)=>trim(preg_replace('/\s+/u',' ',$xp->evaluate('string('.$query.')')));
foreach(['fr','pl','en','nl','it'] as $lang){
 GlobalRegistry::set('lang_code',$lang);ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel($data)]);$html=ob_get_clean();
 $dom=new DOMDocument();@$dom->loadHTML('<?xml encoding="utf-8">'.$html);$xp=new DOMXPath($dom);
 $check($xp->query('//input[@id="ficheRecipePieces"]')->length===1,$lang.': the piece count is there');
 $check($xp->query('//article[@data-kux-work]')->length===5,$lang.': five cards');
 $check($xpText($xp,'//article[@data-kux-work="1"]//h4')==='Ganache montée'&&$xpText($xp,'//article[@data-kux-work="5"]//h4')===['fr'=>'Montage','pl'=>'Montaż','en'=>'Assembly','nl'=>'Opbouw','it'=>'Montaggio'][$lang],$lang.': in work order, the assembly last');
 $check($xp->query('//article[@data-kux-work="1"]//ol/li')->length===4&&$xp->query('//article[@data-kux-work="4"]//ol')->length===0,$lang.': steps listed, none for the décor');
 $check($xp->query('//article[@data-kux-work="1"]//*[contains(@class,"kux-work-times")]/div')->length===3,$lang.': three time tiles for the ganache');
 $check($xp->query('//article[@data-kux-work="1"]//img[contains(@class,"fiche-zoomable")]')->length===2,$lang.': the ganache’s photos open in the viewer');
 $check(str_contains($xpText($xp,'//article[@data-kux-work="3"]//*[contains(@class,"kux-work-skill")]'),'Tempérage du chocolat'),$lang.': the competence under its card');
 $check(abs((float)$xp->evaluate('string(//article[@data-kux-work="3"]//div[contains(@class,"kux-work-row")][span[contains(.,"Praliné maison")]]//@data-kux-ingredient)')-80*150/1040)<0.001,$lang.': the praliné row in the coating, for one piece');
 $check($xp->query('//article[@data-kux-work="4"]//div[contains(@class,"kux-work-row")][span[contains(.,"Pâte d’amande")]]//*[@data-kux-ingredient]')->length===0&&str_contains($xpText($xp,'//article[@data-kux-work="4"]//div[contains(@class,"kux-work-row")][span[contains(.,"Pâte d’amande")]]'),'30 g'),$lang.': unknown batch, the element stays as entered');
 $check($xp->query('//button[@data-kux-print-open][@aria-controls="kuxRecipeTicket"]')->length===1,$lang.': the print button opens the ticket');
 $check($xp->query('//dialog[@id="kuxRecipeTicket"][not(@open)][@aria-labelledby="kuxRecipeTicketTitle"]')->length===1&&$xp->query('//h2[@id="kuxRecipeTicketTitle"]')->length===1,$lang.': the ticket is a modal, closed at first');
 $check($xp->query('//*[@data-kux-ticket]//*[@data-kux-line="preparation"]')->length===5&&$xp->query('//*[@data-kux-ticket]//*[@data-kux-line="step"]')->length===14,$lang.': the ticket lists the five preparations and their 14 steps');
 $check($xp->query('//dialog[@id="kuxRecipeTicket"]//button[@data-kux-print-send][@disabled][@aria-describedby="kuxRecipeTicketStatus"]')->length===1,$lang.': dispatch waits for a verified till');
 $check($xp->query('//dialog[@id="kuxRecipeTicket"]//button')->length===2&&$xp->query('//dialog[@id="kuxRecipeTicket"]//button[@data-k-close][@aria-label]')->length===1&&$xp->query('//dialog[@id="kuxRecipeTicket"]//*[contains(@class,"kux-ticket-facts")]')->length===0,$lang.': the ticket, a cross and one button, nothing said twice');
 // Each preparation is a drop-down: the first one open, the others closed; inside, « Ingrédients » shown, « Mise en œuvre » hidden.
 // The décor has ingredients only: no tabs, its page alone.
 $check($xp->query('//article[@data-kux-work="1"]//button[@data-kux-work-toggle][@aria-expanded="true"][@aria-controls="kuxWorkBody1"]')->length===1&&$xp->query('//div[@id="kuxWorkBody1"][not(@hidden)]')->length===1,$lang.': the first preparation is open');
 $check($xp->query('//button[@data-kux-work-toggle][@aria-expanded="false"]')->length===4&&$xp->query('//div[contains(@class,"kux-work-body")][@hidden]')->length===4,$lang.': the other four are closed');
 $check($xp->query('//*[@role="tablist"][count(button[@role="tab"])=2]')->length===4&&$xp->query('//button[@role="tab"][@aria-selected="true"][starts-with(@id,"kuxWorkTabRecipe")]')->length===4&&$xp->query('//article[@data-kux-work="4"]//*[@role="tablist" or @role="tab" or @role="tabpanel"]')->length===0,$lang.': two tabs where there are two pages, the ingredients chosen');
 $check($xp->query('//section[@role="tabpanel"][starts-with(@id,"kuxWorkSteps")][@hidden]')->length===4&&$xp->query('//section[@role="tabpanel"][starts-with(@id,"kuxWorkRecipe")][not(@hidden)]')->length===4&&$xp->query('//section[@id="kuxWorkRecipe4"][not(@hidden)][not(@role)]')->length===1&&$xp->query('//section[@id="kuxWorkSteps4"]')->length===0,$lang.': one page per tab');
 // The quantities come first: no subtitle, no sentence, and the recipe's own yield only once the chosen count differs.
 $check($xp->query('//section[@id="ficheGeneralPanel"]//h3')->length===0&&$xp->query('//section[@id="ficheGeneralPanel"]//h5')->length===0&&$xp->query('//section[@id="ficheGeneralPanel"]//p[not(@hidden)][not(ancestor::article)]')->length===0&&$xp->query('//p[@id="ficheRecipeYield"][@hidden]')->length===1,$lang.': one line, then the cards');
 $check($xp->query('//label[@for="ficheRecipePieces"]')->length===1&&$xp->query('//button[@data-kux-print-open][@aria-label]')->length===1,$lang.': the count and the printer have a name');
 $check($xp->query('//section[@id="kuxWorkSteps1"]//ol/li')->length===4&&$xp->query('//section[@id="kuxWorkSteps1"]//*[contains(@class,"kux-work-times")]')->length===1&&$xp->query('//section[@id="kuxWorkRecipe1"]//div[contains(@class,"kux-work-row")]')->length===2,$lang.': ingredients on their page, times and steps under « Mise en œuvre »');
 $check(!str_contains($html,'recipe_work_')&&!str_contains($html,'recipe_print_')&&!str_contains($html,'recipe_ticket_'),$lang.': every text translated');
 if($lang==='fr'){
  $check($xpText($xp,'//article[@data-kux-work="2"]//header//h4/following-sibling::span')==='Sous-recette de la préparation 3'&&$xpText($xp,'//section[@id="kuxWorkSteps2"]//*[contains(@class,"kux-work-batch")]')==='Lot de base 200 g','fr: the praliné says where it goes, its batch stays with its steps');
  $check([$xpText($xp,'//article[@data-kux-work="5"]//*[contains(@class,"kux-work-amount")]'),$xpText($xp,'//article[@data-kux-work="1"]//header//h4/following-sibling::span')]===['1 pièce','Sous-recette'],'fr: the assembly gives the pieces, a preparation says what it is');
  $check(array_map(fn($id)=>str_replace("\u{00A0}",' ',$xpText($xp,'//button[@id="'.$id.'"]')),['kuxWorkTabRecipe1','kuxWorkTabSteps1','kuxWorkTabRecipe5'])===['Ingrédients · 2','Mise en œuvre · 4','Ingrédients · 4'],'fr: each tab says what it holds');
  $check($xpText($xp,'//p[@id="ficheRecipeYield"]')==='Rendement : 1 pièce','fr: the recipe’s own yield is ready');
  // With the Vente module, the allergens speak the tablet's language; without it, the API's words stay.
  $allergens=\App\Kitchen\core\Support\VenteGate::open()?'Fruits à coque, Lait':'nuts, milk';
  $check(str_contains($xpText($xp,'//*[@data-kux-ticket]'),'Allergènes : '.$allergens)&&str_contains($xpText($xp,'//*[@data-kux-ticket]'),'Document interne, non fiscal'),'fr: allergens and « non fiscal » on the ticket');
  $check($xp->query('//*[@id="kuxRecipeTicketStatus"][@role="status"][@data-accepted]')->length===1,'fr: accessible dispatch status');
  file_put_contents($dir.'/kitchen-recipe.html',$html);
 }
 if($lang==='pl'){
  $check(str_replace("\u{00A0}",' ',$xpText($xp,'//button[@id="kuxWorkTabSteps2"]'))==='Wykonanie · 3'&&$xpText($xp,'//article[@data-kux-work="2"]//header//h4/following-sibling::span')==='Podreceptura przygotowania 3','pl: same tabs, same words');
 }
}
// Only one card (no sub-recipe): it is named after the product. Ingredients only: no tabs, nothing said about missing steps.
GlobalRegistry::set('lang_code','fr');ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel(['object'=>['id'=>7,'name'=>'Croissant'],'recipe'=>['id'=>7,'yield_quantity'=>12,'elements'=>[$ing(1,'Farine',1000)]]])]);$html=ob_get_clean();
$dom=new DOMDocument();@$dom->loadHTML('<?xml encoding="utf-8">'.$html);$xp=new DOMXPath($dom);
$check($xp->query('//article[@data-kux-work]')->length===1&&$xpText($xp,'//article[@data-kux-work="1"]//h4')==='Croissant','A single recipe: one card named after the product');
$check($xp->query('//div[@id="kuxWorkBody1"][not(@hidden)]')->length===1&&$xp->query('//*[@role="tablist"]')->length===0&&$xp->query('//section[@id="kuxWorkRecipe1"][not(@hidden)]//*[contains(@class,"kux-work-row")]')->length===1&&$xp->query('//*[contains(@class,"kux-work-empty")]')->length===0,'A single recipe: open on its ingredients, no tabs');
$check($xpText($xp,'//article[@data-kux-work="1"]//*[contains(@class,"kux-work-amount")]')==='12 pièces','A single recipe: its pieces on the band');
// The other shapes: steps without ingredients, nothing but a yield, and a recipe without a yield. Shelf life in words.
$sheet=function(array $data)use($controller){ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel($data)]);$dom=new DOMDocument();@$dom->loadHTML('<?xml encoding="utf-8">'.ob_get_clean());return new DOMXPath($dom);};
$xp=$sheet(['object'=>['id'=>8,'name'=>'Glaçage'],'preparation'=>['types'=>[],'steps'=>$steps('Fondre.','Verser.')]]);
$check($xp->query('//*[@role="tablist"]')->length===0&&$xp->query('//section[@id="kuxWorkSteps1"][not(@hidden)]//li')->length===2&&$xp->query('//section[@id="kuxWorkRecipe1"]')->length===0,'Steps without ingredients: the steps show at once');
$check($xp->query('//input[@id="ficheRecipePieces"]')->length===0&&$xp->query('//p[@id="ficheRecipeYield"]')->length===0&&$xp->query('//button[@data-kux-print-open]')->length===1&&$xpText($xp,'//article//*[contains(@class,"kux-work-amount")]')==='','No yield: no count to choose, the printer stays');
$xp=$sheet(['object'=>['id'=>8,'name'=>'Vide'],'recipe'=>['id'=>8,'yield_quantity'=>4,'elements'=>[]]]);
$check($xpText($xp,'//section[@id="kuxWorkRecipe1"]')==='Aucun ingrédient enregistré.','Nothing recorded: the card says so');
foreach(['SSL'=>'24 h · Courte','MSL'=>'24 h · Moyenne','LSL'=>'24 h · Longue','XYZ'=>'24 h',''=>'24 h'] as $code=>$expected){
 $xp=$sheet(['object'=>['id'=>8,'name'=>'Tarte','shelf_life_minutes'=>1440,'shelf_life_category'=>$code]]);
 $check($xpText($xp,'//*[@data-fiche-fact="shelf-life"]/dd')===$expected,'Shelf life in words for « '.$code.' »: '.$expected);
}
// Verify actual Kitchen proxy decisions, including an API rejection of a locally valid shift.
$printApi = new class extends ApiClient {
    public array $reply;
    public function __construct() {}
    public function get($path, $decode = true) {
        if ($path !== '/shops/2/print-jobs/settings') throw new RuntimeException('Unexpected print settings route');
        return $this->reply;
    }
};
$prints = new RecipePrintController($printApi);
$_SERVER['HTTP_X_REQUESTED_WITH'] = 'XMLHttpRequest';
$_COOKIE[ShiftSession::COOKIE] = ShiftSession::rules()->sign(81, 'Fixture', time(), time(), JWT_SECRET_KEY, 2, gmdate('Y-m-d'));
foreach ([401,403,503] as $code) {
    $printApi->reply = ['success' => false, 'error' => $code];
    $response = $prints->settings();
    $body = json_decode($response->getContent(), true);
    $check([$response->getStatusCode(), $body['state']] === ($code === 503 ? [502,'unavailable'] : [$code,'session']), 'Readiness HTTP '.$code);
}
foreach ([
    [null, 'unknown', 'unknown', time(), 'unassigned'],
    [5, 'unknown', 'unknown', time(), 'unreported'],
    [5, 'unsupported', 'unknown', time(), 'unsupported'],
    [5, 'supported', 'unknown', time(), 'unknown'],
    [5, 'supported', 'ready', time(), 'ready'],
    [5, 'supported', 'unconfigured', time(), 'unconfigured'],
    [5, 'supported', 'ready', time() - 300, 'offline'],
    [5, 'supported', 'ready', null, 'unknown'],
    [5, 'supported', 'ready', 'invalid', 'unknown'],
    [5, 'supported', 'ready', time() + 7200, 'unknown'],
] as [$device, $capability, $readiness, $seen, $expected]) {
    $printApi->reply = ['success'=>true, 'data'=>['assignments'=>[[
        'type'=>'recipe_ticket', 'device_id'=>$device, 'capability'=>$capability,
        'readiness'=>$readiness, 'last_seen'=>is_int($seen) ? gmdate('Y-m-d H:i:s', $seen) : $seen,
    ]]]];
    $response = $prints->settings();
    $check(json_decode($response->getContent(), true) === ['state'=>$expected, 'scope'=>'2.81.7'], 'Scoped print readiness '.$expected);
}
$_SERVER['HTTP_X_RECIPE_PRINT_SCOPE'] = '2.82.7';
$check($prints->create()->getStatusCode() === 403, 'A stale tab cannot enqueue under a different actor');
echo "PASS: $count recipe work-plan checks\n";
